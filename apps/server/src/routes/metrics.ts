import { Router } from 'express';
import { ERROR_CODES, createGateSchema, createMetricSchema, updateGateSchema } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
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

  router.post('/metrics', requireRole('admin', 'qa'), validateBody(createMetricSchema), (req, res, next) => {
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

  router.delete('/metrics/:id', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id, is_builtin FROM metrics WHERE id = ?`)
      .get(id) as { id: string; is_builtin: number } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '指标算子不存在'));
      return;
    }
    if (Number(row.is_builtin) === 1) {
      next(new AppError(409, ERROR_CODES.CONFLICT, '内置核心算子不可删除'));
      return;
    }
    db.sqlite.prepare(`DELETE FROM metrics WHERE id = ?`).run(id);
    sendSuccess(req, res, { id, deleted: true });
  });

  router.get('/gates', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM quality_gates ORDER BY is_default DESC, created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapGateRow));
  });

  router.post('/gates', requireRole('admin', 'qa'), validateBody(createGateSchema), (req, res) => {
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

  router.patch('/gates/:id', requireRole('admin', 'qa'), validateBody(updateGateSchema), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT * FROM quality_gates WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '质量门禁不存在'));
      return;
    }
    const current = mapGateRow(row);
    const body = req.body as ReturnType<typeof updateGateSchema.parse>;

    if (body.isDefault === true) {
      db.sqlite.prepare(`UPDATE quality_gates SET is_default = 0`).run();
    }

    db.sqlite
      .prepare(
        `UPDATE quality_gates SET
          name = ?, description = ?, min_overall_score = ?, min_pass_rate = ?,
          max_p95_latency_ms = ?, min_safety_score = ?, is_default = ?
         WHERE id = ?`,
      )
      .run(
        body.name ?? current.name,
        body.description ?? current.description,
        body.minOverallScore ?? current.minOverallScore,
        body.minPassRate ?? current.minPassRate,
        body.maxP95LatencyMs ?? current.maxP95LatencyMs,
        body.minSafetyScore ?? current.minSafetyScore,
        (body.isDefault ?? current.isDefault) ? 1 : 0,
        id,
      );

    const updated = db.sqlite
      .prepare(`SELECT * FROM quality_gates WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapGateRow(updated));
  });

  router.delete('/gates/:id', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id, is_default FROM quality_gates WHERE id = ?`)
      .get(id) as { id: string; is_default: number } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '质量门禁不存在'));
      return;
    }
    if (Number(row.is_default) === 1) {
      next(new AppError(409, ERROR_CODES.CONFLICT, '默认质量门禁不可删除，请先指定其他默认门禁'));
      return;
    }
    const runRef = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM eval_runs WHERE gate_id = ?`)
      .get(id) as { cnt: number };
    const schedRef = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM eval_schedules WHERE gate_id = ?`)
      .get(id) as { cnt: number };
    if (Number(runRef.cnt) > 0 || Number(schedRef.cnt) > 0) {
      next(
        new AppError(
          409,
          ERROR_CODES.CONFLICT,
          '该质量门禁已被历史评测任务或巡检计划引用，请先清理关联记录后再删除',
        ),
      );
      return;
    }
    db.sqlite.prepare(`DELETE FROM quality_gates WHERE id = ?`).run(id);
    sendSuccess(req, res, { id, deleted: true });
  });

  return router;
}
