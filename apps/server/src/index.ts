import { env } from './config/env.js';
import { EvalMeshDB } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { startBackgroundScheduler } from './engine/scheduler.js';
import { createApp } from './app.js';

async function bootstrap(): Promise<void> {
  const db = new EvalMeshDB(env.dbPath);
  await seedDatabaseIfEmpty(db);
  const scheduler = startBackgroundScheduler(db);

  const app = createApp(db);
  const server = app.listen(env.port, env.host, () => {
    console.log(
      `[EvalMesh-衡脉评测中台] v3.0 后端服务已启动: http://localhost:${env.port} (DB: ${env.dbPath}, auth=${env.requireAuth}, seedDemo=${env.seedDemo}, concurrency=${env.evalConcurrency}, scheduler=${env.enableScheduler})`,
    );
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[EvalMesh] 收到 ${signal}，正在优雅停止服务与数据库连接...`);
    scheduler.stop();
    const forceCloseTimer = setTimeout(() => {
      try {
        db.close();
      } catch {
        // ignore double-close
      }
      process.exitCode = 0;
    }, 5000);
    forceCloseTimer.unref();

    server.close(() => {
      clearTimeout(forceCloseTimer);
      try {
        db.close();
      } catch {
        // ignore double-close
      }
      console.log('[EvalMesh] 服务已安全关闭');
      process.exitCode = 0;
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[EvalMesh] 启动失败:', err);
  process.exitCode = 1;
});
