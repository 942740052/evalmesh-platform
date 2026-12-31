import type { NextFunction, Request, Response } from 'express';

/**
 * Lightweight structured HTTP access logger.
 * - Disabled automatically during tests (`NODE_ENV=test` or `EVALMESH_QUIET_LOGS=true`).
 * - Emits JSON lines in production (`NODE_ENV=production`) for log collectors (SLS/Loki/ELK).
 * - Emits concise single-line logs in development.
 */
export function accessLogMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === 'test' || process.env.EVALMESH_QUIET_LOGS === 'true') {
    next();
    return;
  }

  // Focus access logs on API traffic to avoid noisy static asset lines
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Math.round((Number(process.hrtime.bigint() - startNs) / 1e6) * 10) / 10;
    const actor = req.authUser?.username ?? (req.openProject ? `open:${req.openProject.code}` : 'anonymous');
    const requestId = req.requestId ?? '-';
    const status = res.statusCode;

    if (process.env.NODE_ENV === 'production') {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
          type: 'http_access',
          method: req.method,
          path: req.originalUrl,
          status,
          durationMs,
          requestId,
          actor,
        }),
      );
    } else {
      console.log(
        `[HTTP] ${req.method} ${req.originalUrl} ${status} ${durationMs}ms req=${requestId} actor=${actor}`,
      );
    }
  });

  next();
}
