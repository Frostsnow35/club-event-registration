import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { initializeDatabase } from './db.js';

const databasePath = process.env.DATABASE_PATH ?? 'data/club-event-registration.db';
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
initializeDatabase(database);
console.log('database schema initialized');
database.close();