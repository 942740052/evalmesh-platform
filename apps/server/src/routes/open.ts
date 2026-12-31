import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  ERROR_CODES,
  createTelemetrySchema,
  openTriggerRunSchema,
  riskShieldRedTeamSampleSchema,
  type DataPlatformWideEvent,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { verifyAuthToken } from '../middleware/auth.js';
import { createAndExecuteRun, getRunById } from '../engine/runner.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';
import { escapeCsvCell } from '../utils/url-guard.js';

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
   * Batch export endpoint for Data Middle Platform offline ETL / DolphinScheduler / DataX / EDP S3 Manifest pulling.
   * Supports `?format=json` (default), `?format=edp-csv`, and `?format=edp-manifest` (SHA-256 + partition metadata).
   */
  router.get('/metrics/export', (req, res, next) => {
    // Under strict auth mode, require either a valid X-EvalMesh-Key, Bearer token, or EVALMESH_EXPORT_KEY
    if (process.env.EVALMESH_REQUIRE_AUTH === 'true') {
      const apiKey = req.header('x-evalmesh-key');
      const authHeader = req.header('authorization');
      const exportKey = process.env.EVALMESH_EXPORT_KEY?.trim();

      let authorized = false;
      if (apiKey) {
        if (exportKey && apiKey === exportKey) {
          authorized = true;
        } else {
          const proj = db.sqlite
            .prepare(`SELECT id FROM projects WHERE api_key = ? AND status = 'ACTIVE'`)
            .get(apiKey);
          if (proj) authorized = true;
        }
      }
      if (!authorized && authHeader?.startsWith('Bearer ')) {
        const verified = verifyAuthToken(authHeader.slice(7).trim());
        if (verified) authorized = true;
      }
      if (!authorized) {
        next(
          new AppError(
            401,
            ERROR_CODES.UNAUTHORIZED,
            '严格认证模式下导出指标宽表需提供有效 X-EvalMesh-Key 或 Bearer 令牌',
          ),
        );
        return;
      }
    }

    const since = typeof req.query.since === 'string' ? req.query.since : '1970-01-01T00:00:00.000Z';
    const format = typeof req.query.format === 'string' ? req.query.format : 'json';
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

    if (format === 'edp-csv' || format === 'edp-manifest') {
      const header =
        'biz_date,event_id,project_code,target_version,dataset_code,lineage_snapshot_id,overall_score,pass_rate,p95_latency_ms,gate_verdict';
      const csvLines = records.map((ev) => {
        const bizDate = (ev.occurredAt ?? nowIso()).slice(0, 10);
        return [
          bizDate,
          ev.eventId ?? '',
          ev.project?.projectCode ?? '',
          ev.project?.targetVersion ?? '',
          ev.lineage?.datasetCode ?? '',
          ev.lineage?.lineageSnapshotId ?? '',
          ev.evaluation?.overallScore ?? 0,
          ev.evaluation?.passRate ?? 0,
          ev.evaluation?.p95LatencyMs ?? 0,
          ev.evaluation?.gateVerdict ?? '',
        ]
          .map(escapeCsvCell)
          .join(',');
      });
      const csvContent = [header, ...csvLines].join('\n') + '\n';

      if (format === 'edp-csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="evalmesh_metrics_partition.csv"');
        res.send(csvContent);
        return;
      }

      const sha256 = crypto.createHash('sha256').update(csvContent, 'utf8').digest('hex');
      const today = nowIso().slice(0, 10);
      sendSuccess(req, res, {
        schema_version: 1,
        dataset_id: 'evalmesh_run_metrics',
        coverage: { from: today, to: today },
        data_as_of: nowIso(),
        partitions: [
          {
            biz_date: today,
            key: `evalmesh/metrics/${today}.csv`,
            sha256,
            rows: records.length,
          },
        ],
        csvDownloadUrl: `/api/v1/open/metrics/export?since=${encodeURIComponent(since)}&format=edp-csv`,
      });
      return;
    }

    sendSuccess(req, res, {
      schemaVersion: '1.0',
      tableHint: 'dws_evalmesh_run_metrics_di',
      count: records.length,
      records,
    });
  });

  /**
   * Native Tri-Platform inbound endpoint receiving red-team attack / false-positive samples
   * pushed from RiskShield-盾脉安全风控中台 (`risk.redteam.sample`).
   * Authenticates via `X-RiskShield-Signature` (HMAC-SHA256 with RISKSHIELD_WEBHOOK_SECRET)
   * or `X-EvalMesh-Key` (project API key).
   */
  router.post(
    '/trimesh/riskshield-samples',
    validateBody(riskShieldRedTeamSampleSchema),
    (req, res, next) => {
      const apiKey = req.header('x-evalmesh-key')?.trim();
      const sigHeader = req.header('x-riskshield-signature')?.trim();
      const webhookSecret = process.env.RISKSHIELD_WEBHOOK_SECRET?.trim();

      let keyProject: { id: string; code: string; name: string } | undefined;
      let signatureValid = false;

      if (apiKey) {
        keyProject = db.sqlite
          .prepare(`SELECT id, code, name FROM projects WHERE api_key = ? AND status = 'ACTIVE'`)
          .get(apiKey) as { id: string; code: string; name: string } | undefined;
      }

      if (webhookSecret && sigHeader) {
        const rawBody =
          (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body);
        const expected = `sha256=${crypto
          .createHmac('sha256', webhookSecret)
          .update(rawBody, 'utf8')
          .digest('hex')}`;
        const a = Buffer.from(sigHeader);
        const b = Buffer.from(expected);
        signatureValid = a.length === b.length && crypto.timingSafeEqual(a, b);
      }

      const requireAuth = process.env.EVALMESH_REQUIRE_AUTH === 'true';
      if ((requireAuth || webhookSecret) && !keyProject && !signatureValid) {
        next(
          new AppError(
            401,
            ERROR_CODES.UNAUTHORIZED,
            '缺少或无效的风控中台鉴权凭据（请提供有效 X-RiskShield-Signature 或 X-EvalMesh-Key）',
          ),
        );
        return;
      }

      const body = req.body as ReturnType<typeof riskShieldRedTeamSampleSchema.parse>;

      // Resolve target project: exact projectCode match -> API key project -> first active project
      const matchedProject =
        (db.sqlite
          .prepare(`SELECT id, code, name FROM projects WHERE code = ?`)
          .get(body.projectCode) as { id: string; code: string; name: string } | undefined) ??
        keyProject ??
        (db.sqlite
          .prepare(`SELECT id, code, name FROM projects ORDER BY created_at ASC LIMIT 1`)
          .get() as { id: string; code: string; name: string } | undefined);

      if (!matchedProject) {
        next(
          new AppError(
            404,
            ERROR_CODES.NOT_FOUND,
            `未找到可关联的目标项目 (${body.projectCode})，请先在评测中台注册项目`,
          ),
        );
        return;
      }

      const id = genId('tel');
      const now = nowIso();
      const traceId = body.eventId ?? `rs_${genId('red')}`;
      const normalizedInput =
        typeof body.input === 'string' ? { query: body.input, prompt: body.input } : body.input;
      const normalizedOutput = {
        blockedBy: body.sourcePlatform,
        expectedVerdict: body.expectedVerdict,
        riskScore: body.riskScore,
        category: body.category,
      };
      const metadata = {
        sourcePlatform: body.sourcePlatform,
        eventType: body.eventType,
        scene: body.scene,
        category: body.category,
        expectedVerdict: body.expectedVerdict,
        riskScore: body.riskScore,
        reportedProjectCode: body.projectCode,
        capturedAt: body.capturedAt ?? now,
        signatureVerified: signatureValid,
      };

      db.sqlite
        .prepare(
          `INSERT INTO telemetry_traces (
            id, project_id, trace_id, version, input_json, output_json, latency_ms, user_feedback, metadata_json, promoted_dataset_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 'thumbs_down', ?, NULL, ?)`,
        )
        .run(
          id,
          matchedProject.id,
          traceId,
          `riskshield-${body.scene.toLowerCase()}`,
          JSON.stringify(normalizedInput),
          JSON.stringify(normalizedOutput),
          JSON.stringify(metadata),
          now,
        );

      sendSuccess(
        req,
        res,
        {
          id,
          projectCode: matchedProject.code,
          reportedProjectCode: body.projectCode,
          traceId,
          category: body.category,
          riskScore: body.riskScore,
          signatureVerified: signatureValid,
          acceptedAt: now,
        },
        201,
      );
    },
  );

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
    const run = getRunById(db, String(req.params.runId));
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
