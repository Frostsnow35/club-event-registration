import Database from 'better-sqlite3';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { initializeDatabase } from './db.js';

const databasePath = process.env.DATABASE_PATH ?? 'data/club-event-registration.db';
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const database = new Database(databasePath);
initializeDatabase(database);
const port = Number(process.env.PORT ?? 3000);

const app = createApp(database);

// 单端口部署：API 之外由同一 Express 进程托管前端构建产物。
const frontendDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
const indexHtml = path.join(frontendDist, 'index.html');
if (fs.existsSync(indexHtml)) {
  app.use(express.static(frontendDist));
  app.use((request, response, next) => {
    if (request.method === 'GET' && !request.path.startsWith('/api/')) {
      return response.sendFile(indexHtml);
    }
    return next();
  });
}

app.listen(port, '0.0.0.0', () => {
  console.log(`backend listening on http://0.0.0.0:${port}`);
});