import { Router } from 'express';
import {
  ERROR_CODES,
  createProjectSchema,
  updateProjectSchema,
  type GateVerdict,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
import { pingProjectTarget } from '../engine/adapters.js';
import { cancelEvaluationRun, mapProjectRow } from '../engine/runner.js';
import { encryptAdapterConfig, sanitizeProjectForApi } from '../utils/crypto.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';
import { genApiKey, genId, nowIso } from '../utils/id.js';

export function createProjectsRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : undefined;
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : undefined;

    let sql = `SELECT * FROM projects WHERE 1=1`;
    const params: string[] = [];
    if (typeFilter && typeFilter !== 'all') {
      sql += ` AND type = ?`;
      params.push(typeFilter);
    }
    if (keyword) {
      sql += ` AND (name LIKE ? OR code LIKE ? OR owner LIKE ?)`;
      params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    sql += ` ORDER BY created_at DESC`;

    const rows = db.sqlite.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const projects = rows.map((row) => {
      const p = mapProjectRow(row);
      const stat = db.sqlite
        .prepare(
          `SELECT COUNT(*) AS run_count FROM eval_runs WHERE project_id = ?`,
        )
        .get(p.id) as { run_count: number };
      const latest = db.sqlite
        .prepare(
          `SELECT overall_score, gate_verdict, created_at FROM eval_runs
           WHERE project_id = ? AND status = 'COMPLETED'
           ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        )
        .get(p.id) as Record<string, unknown> | undefined;

      return sanitizeProjectForApi(
        {
          ...p,
          stats: {
            runCount: Number(stat.run_count),
            latestScore: latest ? Number(latest.overall_score) : null,
            latestVerdict: latest ? (latest.gate_verdict as GateVerdict) : null,
            latestRunAt: latest ? String(latest.created_at) : null,
          },
        },
        { maskProjectKey: req.authUser?.role !== 'admin' },
      );
    });

    sendSuccess(req, res, projects);
  });

  router.get('/:id', (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT * FROM projects WHERE id = ? OR code = ?`)
      .get(id, id) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '项目不存在'));
      return;
    }
    sendSuccess(
      req,
      res,
      sanitizeProjectForApi(mapProjectRow(row), {
        maskProjectKey: req.authUser?.role !== 'admin',
      }),
    );
  });

  router.post('/', requireRole('admin'), validateBody(createProjectSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createProjectSchema.parse>;
    try {
      assertSafeOutboundUrl(body.endpointUrl, {
        allowMockSchemes: body.adapterType === 'builtin-simulator',
      });
      if (body.adapterConfig.healthCheckUrl) {
        assertSafeOutboundUrl(body.adapterConfig.healthCheckUrl);
      }
      if (body.adapterConfig.authUrl) {
        assertSafeOutboundUrl(body.adapterConfig.authUrl);
      }
    } catch (err) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          err instanceof Error ? err.message : '非法目标 URL',
        ),
      );
      return;
    }
    const exists = db.sqlite
      .prepare(`SELECT id FROM projects WHERE code = ?`)
      .get(body.code);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `项目编码 ${body.code} 已存在`));
      return;
    }

    const id = genId('proj');
    const apiKey = genApiKey();
    const now = nowIso();

    db.sqlite
      .prepare(
        `INSERT INTO projects (
          id, code, name, description, type, owner, environment, adapter_type, endpoint_url,
          adapter_config_json, api_key, baseline_version, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      )
      .run(
        id,
        body.code,
        body.name,
        body.description,
        body.type,
        body.owner,
        body.environment,
        body.adapterType,
        body.endpointUrl,
        JSON.stringify(encryptAdapterConfig(body.adapterConfig)),
        apiKey,
        body.baselineVersion,
        now,
        now,
      );

    const created = db.sqlite.prepare(`SELECT * FROM projects WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >;
    sendSuccess(req, res, sanitizeProjectForApi(mapProjectRow(created)), 201);
  });

  router.patch('/:id', requireRole('admin'), validateBody(updateProjectSchema), (req, res, next) => {
    const row = db.sqlite
      .prepare(`SELECT * FROM projects WHERE id = ?`)
      .get(String(req.params.id)) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '项目不存在'));
      return;
    }

    const current = mapProjectRow(row);
    const body = req.body as ReturnType<typeof updateProjectSchema.parse>;
    try {
      const nextAdapter = body.adapterType ?? current.adapterType;
      if (body.endpointUrl) {
        assertSafeOutboundUrl(body.endpointUrl, {
          allowMockSchemes: nextAdapter === 'builtin-simulator',
        });
      }
      if (body.adapterConfig?.healthCheckUrl) {
        assertSafeOutboundUrl(body.adapterConfig.healthCheckUrl);
      }
      if (body.adapterConfig?.authUrl) {
        assertSafeOutboundUrl(body.adapterConfig.authUrl);
      }
    } catch (err) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          err instanceof Error ? err.message : '非法目标 URL',
        ),
      );
      return;
    }
    const now = nowIso();

    db.sqlite
      .prepare(
        `UPDATE projects SET
          name = ?, description = ?, type = ?, owner = ?, environment = ?,
          adapter_type = ?, endpoint_url = ?, adapter_config_json = ?,
          baseline_version = ?, status = ?, updated_at = ?
        WHERE id = ?`,
      )
      .run(
        body.name ?? current.name,
        body.description ?? current.description,
        body.type ?? current.type,
        body.owner ?? current.owner,
        body.environment ?? current.environment,
        body.adapterType ?? current.adapterType,
        body.endpointUrl ?? current.endpointUrl,
        JSON.stringify(
          encryptAdapterConfig(body.adapterConfig ?? current.adapterConfig, current.adapterConfig),
        ),
        body.baselineVersion ?? current.baselineVersion,
        body.status ?? current.status,
        now,
        current.id,
      );

    const updated = db.sqlite
      .prepare(`SELECT * FROM projects WHERE id = ?`)
      .get(current.id) as Record<string, unknown>;
    sendSuccess(req, res, sanitizeProjectForApi(mapProjectRow(updated)));
  });

  router.post('/:id/rotate-key', requireRole('admin'), (req, res, next) => {
    const projId = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT * FROM projects WHERE id = ?`)
      .get(projId) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '项目不存在'));
      return;
    }
    const newKey = genApiKey();
    db.sqlite
      .prepare(`UPDATE projects SET api_key = ?, updated_at = ? WHERE id = ?`)
      .run(newKey, nowIso(), projId);
    sendSuccess(req, res, { id: projId, apiKey: newKey });
  });

  router.post('/:id/ping', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const row = db.sqlite
        .prepare(`SELECT * FROM projects WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!row) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '项目不存在'));
        return;
      }
      const result = await pingProjectTarget(mapProjectRow(row));
      sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireRole('admin'), (req, res, next) => {
    const projId = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id FROM projects WHERE id = ?`)
      .get(projId) as { id: string } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '项目不存在'));
      return;
    }

    const activeRuns = db.sqlite
      .prepare(`SELECT id FROM eval_runs WHERE project_id = ? AND status IN ('QUEUED', 'RUNNING')`)
      .all(projId) as Array<{ id: string }>;
    for (const r of activeRuns) {
      cancelEvaluationRun(String(r.id));
    }

    db.sqlite.prepare(`DELETE FROM projects WHERE id = ?`).run(projId);
    sendSuccess(req, res, { id: projId, deleted: true });
  });

  return router;
}
