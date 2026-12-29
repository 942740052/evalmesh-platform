import { env } from './config/env.js';
import { EvalMeshDB } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { startBackgroundScheduler } from './engine/scheduler.js';
import { createApp } from './app.js';

async function bootstrap(): Promise<void> {
  const db = new EvalMeshDB(env.dbPath);
  await seedDatabaseIfEmpty(db);
  startBackgroundScheduler(db);

  const app = createApp(db);
  app.listen(env.port, env.host, () => {
    console.log(
      `[EvalMesh-衡脉评测中台] v2.1 后端服务已启动: http://localhost:${env.port} (DB: ${env.dbPath}, auth=${env.requireAuth}, seedDemo=${env.seedDemo}, concurrency=${env.evalConcurrency}, scheduler=${env.enableScheduler})`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('[EvalMesh] 启动失败:', err);
  process.exit(1);
});
