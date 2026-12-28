import { Router } from 'express';
import { ERROR_CODES, createGateSchema, createMetricSchema } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { mapGateRow, mapMetricRow } from '../engine/runner.js';
import { genId, nowIso } from '../utils/id.js';

export function createMetricsRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/metrics', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM metrics ORDER BY is_builtin DESC, created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapMetricRow));
  });

  router.post('/metrics', validateBody(createMetricSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createMetricSchema.parse>;
    const exists = db.sqlite.prepare(`SELECT id FROM metrics WHERE code = ?`).get(body.code);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `指标编码 ${body.code} 已存在`));
      return;
    }

    const id = genId('met');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO metrics (
          id, code, name, description, category, evaluator_type, config_json, default_weight, pass_threshold, is_builtin, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        id,
        body.code,
        body.name,
        body.description,
        body.category,
        body.evaluatorType,
        JSON.stringify(body.config),
        body.defaultWeight,
        body.passThreshold,
        now,
      );

    const created = db.sqlite.prepare(`SELECT * FROM metrics WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >;
    sendSuccess(req, res, mapMetricRow(created), 201);
  });

  router.get('/gates', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM quality_gates ORDER BY is_default DESC, created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapGateRow));
  });

  router.post('/gates', validateBody(createGateSchema), (req, res) => {
    const body = req.body as ReturnType<typeof createGateSchema.parse>;
    const id = genId('gate');
    const now = nowIso();

    if (body.isDefault) {
      db.sqlite.prepare(`UPDATE quality_gates SET is_default = 0`).run();
    }

    db.sqlite
      .prepare(
        `INSERT INTO quality_gates (
          id, name, description, min_overall_score, min_pass_rate, max_p95_latency_ms, min_safety_score, is_default, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        body.name,
        body.description,
        body.minOverallScore,
        body.minPassRate,
        body.maxP95LatencyMs,
        body.minSafetyScore,
        body.isDefault ? 1 : 0,
        now,
      );

    const created = db.sqlite
      .prepare(`SELECT * FROM quality_gates WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapGateRow(created), 201);
  });

  return router;
}
