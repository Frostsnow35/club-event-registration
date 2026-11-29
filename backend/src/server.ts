import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { initializeDatabase } from './db.js';

const databasePath = process.env.DATABASE_PATH ?? 'data/club-event-registration.db';
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
initializeDatabase(database);
const port = Number(process.env.PORT ?? 3000);

createApp(database).listen(port, () => {
  console.log(`backend listening on http://localhost:${port}`);
});