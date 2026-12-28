import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  ERROR_CODES,
  createTelemetrySchema,
  openTriggerRunSchema,
  type DataPlatformWideEvent,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { createAndExecuteRun, getRunById } from '../engine/runner.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';

export function createOpenApiRouter(db: EvalMeshDB): Router {
  const router = Router();

  function requireProjectApiKey(req: Request, _res: Response, next: NextFunction): void {
    const key = req.header('x-evalmesh-key');
    if (!key) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '缺少鉴权请求头 X-EvalMesh-Key'));
      return;
    }
    const row = db.sqlite
      .prepare(`SELECT id, code, name FROM projects WHERE api_key = ? AND status = 'ACTIVE'`)
      .get(key) as { id: string; code: string; name: string } | undefined;
    if (!row) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '无效或已停用的 X-EvalMesh-Key'));
      return;
    }
    req.openProject = row;
    next();
  }

  /**
   * Batch export endpoint for Data Middle Platform offline ETL / DolphinScheduler / DataX pulling.
   */
  router.get('/metrics/export', (req, res) => {
    const since = typeof req.query.since === 'string' ? req.query.since : '1970-01-01T00:00:00.000Z';
    const rows = db.sqlite
      .prepare(
        `SELECT payload_json, ingested_at FROM mock_dataplatform_warehouse
         WHERE ingested_at >= ?
         ORDER BY ingested_at DESC LIMIT 200`,
      )
      .all(since) as Array<{ payload_json: string; ingested_at: string }>;

    const records = rows.map((r) =>
      safeJsonParse<DataPlatformWideEvent>(r.payload_json, {} as DataPlatformWideEvent),
    );
    sendSuccess(req, res, {
      schemaVersion: '1.0',
      tableHint: 'dws_evalmesh_run_metrics_di',
      count: records.length,
      records,
    });
  });

  router.use(requireProjectApiKey);

  router.post('/runs', validateBody(openTriggerRunSchema), async (req, res, next) => {
    try {
      const body = req.body as ReturnType<typeof openTriggerRunSchema.parse>;
      const ds = db.sqlite
        .prepare(`SELECT id FROM datasets WHERE code = ? OR id = ?`)
        .get(body.datasetCode, body.datasetCode) as { id: string } | undefined;
      if (!ds) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, `数据集 ${body.datasetCode} 不存在`));
        return;
      }

      const run = await createAndExecuteRun(db, {
        projectId: req.openProject!.id,
        targetVersion: body.targetVersion,
        datasetId: ds.id,
        gateId: body.gateId,
        metricCodes: body.metricCodes,
        triggerSource: body.triggerSource,
        dispatchToSinks: true,
        waitForCompletion: body.waitForCompletion,
      });
      sendSuccess(req, res, run, 201);
    } catch (err) {
      if (err instanceof Error) {
        next(new AppError(400, ERROR_CODES.VALIDATION_ERROR, err.message));
        return;
      }
      next(err);
    }
  });

  router.get('/runs/:runId', (req, res, next) => {
    const run = getRunById(db, req.params.runId);
    if (!run || run.projectId !== req.openProject!.id) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在或无权访问'));
      return;
    }
    sendSuccess(req, res, run);
  });

  router.post('/telemetry', validateBody(createTelemetrySchema), (req, res) => {
    const body = req.body as ReturnType<typeof createTelemetrySchema.parse>;
    const id = genId('tel');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO telemetry_traces (
          id, project_id, trace_id, version, input_json, output_json, latency_ms, user_feedback, metadata_json, promoted_dataset_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(
        id,
        req.openProject!.id,
        body.traceId,
        body.version,
        JSON.stringify(body.input),
        JSON.stringify(body.output),
        body.latencyMs,
        body.userFeedback,
        JSON.stringify(body.metadata),
        now,
      );

    sendSuccess(
      req,
      res,
      {
        id,
        projectCode: req.openProject!.code,
        traceId: body.traceId,
        acceptedAt: now,
      },
      201,
    );
  });

  return router;
}
