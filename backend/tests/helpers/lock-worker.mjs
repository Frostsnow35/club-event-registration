import Database from 'better-sqlite3';
import { setTimeout } from 'node:timers';
import { parentPort, workerData } from 'node:worker_threads';

const database = new Database(workerData.dbPath);
database.pragma('busy_timeout = 5000');
let released = false;

function closeWorker() {
  if (released) return;
  released = true;
  try {
    database.exec('COMMIT');
  } catch {
    try {
      database.exec('ROLLBACK');
    } catch {
      // Transaction may already have ended.
    }
  }
  database.close();
  parentPort?.postMessage({ type: 'RELEASED', at: Date.now() });
  parentPort?.close();
}

try {
  database.exec('BEGIN IMMEDIATE');
  parentPort?.postMessage({ type: 'LOCKED' });
  parentPort?.on('message', (message) => {
    if (message?.type !== 'RELEASE') return;
    const delay = typeof message.delayMs === 'number' ? message.delayMs : 0;
    setTimeout(closeWorker, delay);
  });
} catch (error) {
  database.close();
  parentPort?.postMessage({ type: 'ERROR', message: error instanceof Error ? error.message : String(error) });
}
