import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../middleware/rate-limit.js';
import { errorHandler } from '../middleware/context.js';

describe('Sliding-window rate limiter', () => {
  it('allows requests within quota and returns 429 once exceeded', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        windowMs: 60_000,
        max: 2,
        keyFn: () => 'test-client',
        message: 'too many requests',
        forceEnableInTest: true,
      }),
    );
    app.get('/ping', (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);

    const r1 = await request(app).get('/ping');
    expect(r1.status).toBe(200);
    expect(r1.headers['x-ratelimit-remaining']).toBe('1');

    const r2 = await request(app).get('/ping');
    expect(r2.status).toBe(200);
    expect(r2.headers['x-ratelimit-remaining']).toBe('0');

    const r3 = await request(app).get('/ping');
    expect(r3.status).toBe(429);
    expect(r3.body.code).toBe('RATE_LIMITED');
    expect(r3.headers['retry-after']).toBeDefined();
  });
});
