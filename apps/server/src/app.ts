import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ERROR_CODES } from '@evalmesh/shared';
import type { EvalMeshDB } from './db/database.js';
import {
  AppError,
  errorHandler,
  requestContextMiddleware,
} from './middleware/context.js';
import { accessLogMiddleware } from './middleware/logger.js';
import { authContextMiddleware, autoAuditMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { createObservabilityRouter } from './routes/observability.js';
import { createAuthRouter } from './routes/auth.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createProjectsRouter } from './routes/projects.js';
import { createDatasetsRouter } from './routes/datasets.js';
import { createMetricsRouter } from './routes/metrics.js';
import { createRunsRouter } from './routes/runs.js';
import { createDataMeshRouter } from './routes/datamesh.js';
import { createGovernanceRouter } from './routes/governance.js';
import { createOpenApiRouter } from './routes/open.js';

export function createApp(db: EvalMeshDB): Express {
  const app = express();

  const rawOrigins = process.env.CORS_ORIGIN?.trim();
  const corsOrigin =
    !rawOrigins || rawOrigins === '*'
      ? true
      : rawOrigins.split(',').map((s) => s.trim()).filter(Boolean);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: corsOrigin }));
  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(requestContextMiddleware);
  app.use(accessLogMiddleware);
  app.use(authContextMiddleware(db));
  app.use(autoAuditMiddleware(db));

  app.use('/api/v1', createObservabilityRouter(db));

  const loginLimiter = createRateLimiter({
    windowMs: 5 * 60_000,
    max: 20,
    message: '登录尝试过于频繁，请 5 分钟后再试',
  });
  const openApiLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 120,
    keyFn: (req) => req.header('x-evalmesh-key') || req.ip || 'unknown',
    message: 'Open API 调用频率超限（120次/分钟），请稍后重试',
  });

  app.post('/api/v1/auth/login', loginLimiter);
  app.use('/api/v1/auth', createAuthRouter(db));
  app.use('/api/v1/dashboard', createDashboardRouter(db));
  app.use('/api/v1/projects', createProjectsRouter(db));
  app.use('/api/v1/datasets', createDatasetsRouter(db));
  app.use('/api/v1', createMetricsRouter(db));
  app.use('/api/v1/runs', createRunsRouter(db));
  app.use('/api/v1/datamesh', createDataMeshRouter(db));
  app.use('/api/v1/governance', createGovernanceRouter(db));
  app.use('/api/v1/open', openApiLimiter, createOpenApiRouter(db));

  // Optional single-process mode (ideal for 2C2G Aliyun deployment): serve compiled React SPA directly
  if (process.env.SERVE_STATIC_WEB === 'true') {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webDistDir =
      process.env.WEB_DIST_DIR ?? path.resolve(__dirname, '../../../web/dist');
    if (fs.existsSync(webDistDir)) {
      app.use(express.static(webDistDir));
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(webDistDir, 'index.html'));
      });
    }
  }

  app.use((_req, _res, next) => {
    next(new AppError(404, ERROR_CODES.NOT_FOUND, '请求的接口路径不存在'));
  });

  app.use(errorHandler);
  return app;
}
