import { Buffer } from 'node:buffer';
import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db.js';

function createFixture() {
  const database = new Database(':memory:');
  initializeDatabase(database);
  database.prepare("INSERT INTO TBL_USER (id, username, password_hash, role, created_at) VALUES (1, 'student', 'hash', 'STUDENT', '2026-12-01 08:00:00')").run();
  database.prepare("INSERT INTO TBL_CLUB (id, name, admin_user_id, created_at) VALUES (1, 'club', 1, '2026-12-01 08:00:00')").run();
  database.prepare(`
    INSERT INTO TBL_ACTIVITY (id, club_id, title, capacity, status, registration_start, registration_end, event_start, location, created_at)
    VALUES (1, 1, 'activity', 1, 'PUBLISHED', '2026-12-01 09:00:00', '2026-12-05 18:00:00', '2026-12-06 14:00:00', 'A1', '2026-12-01 08:00:00')
  `).run();
  return { database, app: createApp(database, { now: () => '2026-12-02 12:00:00' }) };
}

const auth = { Authorization: 'Bearer user-1' };

describe('registration request contract', () => {
  it('authenticates before reading or validating the request body', async () => {
    const { database, app } = createFixture();
    await request(app)
      .post('/api/activities/1/registrations')
      .set('Content-Type', 'text/plain')
      .send('{invalid')
      .expect(401)
      .expect(({ body }) => expect(body.error.code).toBe('UNAUTHENTICATED'));
    expect(database.prepare('SELECT COUNT(*) AS count FROM TBL_REGISTRATION').get()).toEqual({ count: 0 });
    database.close();
  });

  it('accepts an empty JSON object and rejects fields, non-JSON media types, and invalid UTF-8', async () => {
    const { database, app } = createFixture();
    await request(app).post('/api/activities/1/registrations').set(auth).send({}).expect(201);
    await request(app).post('/api/activities/1/registrations').set(auth).send({ userId: 1 }).expect(400);

    const second = database.prepare("INSERT INTO TBL_USER (username, password_hash, role, created_at) VALUES ('student-2', 'hash', 'STUDENT', '2026-12-01 08:00:00')").run();
    const secondUserId = Number(second.lastInsertRowid);
    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth)
      .set('Content-Type', 'text/plain')
      .set('Authorization', `Bearer user-${secondUserId}`)
      .send('{}')
      .expect(400);
    await request(app)
      .post('/api/activities/1/registrations')
      .set('Authorization', `Bearer user-${secondUserId}`)
      .set('Content-Type', 'application/json')
      .send(Buffer.from([0xc3, 0x28]))
      .expect(400);
    database.close();
  });

  it('rejects compressed and oversized request bodies with a client error', async () => {
    const { database, app } = createFixture();
    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth)
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send(Buffer.from('not-gzip'))
      .expect(400);

    await request(app)
      .post('/api/activities/1/registrations')
      .set(auth)
      .set('Content-Type', 'application/json')
      .send(Buffer.from(`{"description":"${'x'.repeat(100 * 1024)}"}`))
      .expect(400);
    database.close();
  });
});
