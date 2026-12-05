import Database from 'better-sqlite3';
import { setTimeout } from 'node:timers';
import { parentPort, workerData } from 'node:worker_threads';

// 退报跨连接测试的连接 A：只操作本测试的临时文件库。
// 持锁期间按主线程指令把目标报名置为合法终态并写对应审计夹具，再由本 worker 的定时器延迟提交；
// 主线程此时阻塞在同步的 BEGIN IMMEDIATE 上，不能依赖主线程定时器释放锁。
const database = new Database(workerData.dbPath);
database.pragma('busy_timeout = 5000');
let finished = false;

function commitAndExit() {
  if (finished) return;
  finished = true;
  try {
    database.exec('COMMIT');
    parentPort?.postMessage({ type: 'RELEASED', committed: true, at: Date.now() });
  } catch (error) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // 事务可能已经结束。
    }
    parentPort?.postMessage({ type: 'ERROR', message: error instanceof Error ? error.message : String(error) });
  }
  database.close();
  parentPort?.close();
}

try {
  database.exec('BEGIN IMMEDIATE');
  parentPort?.postMessage({ type: 'LOCKED' });
  parentPort?.on('message', (message) => {
    if (message?.type !== 'RELEASE') return;
    const target = message.finalize;
    if (target) {
      database.prepare(`UPDATE TBL_REGISTRATION SET status = 'WITHDRAWN', reason_code = 'WITHDRAWN', updated_at = ? WHERE id = ?`)
        .run(target.updatedAt, target.registrationId);
      database.prepare(`
        INSERT INTO TBL_AUDIT_LOG (activity_id, user_id, action, reason_code, capacity_snapshot, valid_count_snapshot, waitlist_seq_snapshot, created_at)
        VALUES (?, ?, 'WITHDRAW', 'WITHDRAWN', ?, ?, ?, ?)
      `).run(target.activityId, target.userId, target.capacity, target.validCount, target.waitlistSeq, target.updatedAt);
    }
    setTimeout(commitAndExit, typeof message.delayMs === 'number' ? message.delayMs : 0);
  });
} catch (error) {
  database.close();
  parentPort?.postMessage({ type: 'ERROR', message: error instanceof Error ? error.message : String(error) });
}
