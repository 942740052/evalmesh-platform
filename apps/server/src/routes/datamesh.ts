import { Router } from 'express';
import {
  ERROR_CODES,
  createDataSinkSchema,
  createDataSourceSchema,
  promoteTelemetrySchema,
  type DataPlatformWideEvent,
  type DataSink,
  type DataSinkEvent,
  type DataSource,
  type MockDataPlatformRecord,
  type TelemetryTrace,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
import { retrySinkEvent } from '../engine/data-mesh.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';

export function createDataMeshRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/sources', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM data_sources ORDER BY created_at DESC`)
      .all() as Array<Record<string, unknown>>;
    const sources: DataSource[] = rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      platformName: String(r.platform_name),
      connectorType: r.connector_type as DataSource['connectorType'],
      endpointUrl: String(r.endpoint_url),
      sourceTable: String(r.source_table),
      domain: String(r.domain),
      description: String(r.description ?? ''),
      status: r.status as DataSource['status'],
      lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : null,
      createdAt: String(r.created_at),
    }));
    sendSuccess(req, res, sources);
  });

  router.post('/sources', requireRole('admin', 'data_eng'), validateBody(createDataSourceSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createDataSourceSchema.parse>;
    try {
      assertSafeOutboundUrl(body.endpointUrl, {
        allowMockSchemes: body.connectorType === 'mock-dataplatform',
      });
    } catch (err) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          err instanceof Error ? err.message : '非法数据源 URL',
        ),
      );
      return;
    }
    const exists = db.sqlite.prepare(`SELECT id FROM data_sources WHERE code = ?`).get(body.code);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `数据源编码 ${body.code} 已存在`));
      return;
    }

    const id = genId('src');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO data_sources (
          id, code, name, platform_name, connector_type, endpoint_url, source_table, domain, description, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      )
      .run(
        id,
        body.code,
        body.name,
        body.platformName,
        body.connectorType,
        body.endpointUrl,
        body.sourceTable,
        body.domain,
        body.description,
        now,
      );

    sendSuccess(
      req,
      res,
      {
        id,
        ...body,
        status: 'ACTIVE',
        lastSyncedAt: null,
        createdAt: now,
      },
      201,
    );
  });

  router.get('/sinks', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM data_sinks ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    const sinks: DataSink[] = rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      platformName: String(r.platform_name),
      sinkType: r.sink_type as DataSink['sinkType'],
      endpointUrl: String(r.endpoint_url),
      targetTable: String(r.target_table),
      enabled: Boolean(r.enabled),
      createdAt: String(r.created_at),
    }));
    sendSuccess(req, res, sinks);
  });

  router.post('/sinks', requireRole('admin', 'data_eng'), validateBody(createDataSinkSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createDataSinkSchema.parse>;
    try {
      assertSafeOutboundUrl(body.endpointUrl, {
        allowMockSchemes: body.sinkType === 'mock-dataplatform',
      });
    } catch (err) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          err instanceof Error ? err.message : '非法回流通道 URL',
        ),
      );
      return;
    }
    const exists = db.sqlite.prepare(`SELECT id FROM data_sinks WHERE code = ?`).get(body.code);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `回流通道编码 ${body.code} 已存在`));
      return;
    }
    const id = genId('sink');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO data_sinks (
          id, code, name, platform_name, sink_type, endpoint_url, target_table, enabled, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        body.code,
        body.name,
        body.platformName,
        body.sinkType,
        body.endpointUrl,
        body.targetTable,
        body.enabled ? 1 : 0,
        now,
      );
    sendSuccess(req, res, { id, ...body, createdAt: now }, 201);
  });

  router.patch('/sinks/:id/toggle', requireRole('admin', 'data_eng'), (req, res, next) => {
    const sinkId = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id, enabled FROM data_sinks WHERE id = ?`)
      .get(sinkId) as { id: string; enabled: number } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '回流通道不存在'));
      return;
    }
    const nextEnabled = row.enabled ? 0 : 1;
    db.sqlite.prepare(`UPDATE data_sinks SET enabled = ? WHERE id = ?`).run(nextEnabled, row.id);
    sendSuccess(req, res, { id: row.id, enabled: Boolean(nextEnabled) });
  });

  router.delete('/sources/:id', requireRole('admin', 'data_eng'), (req, res, next) => {
    const id = String(req.params.id);
    const result = db.sqlite.prepare(`DELETE FROM data_sources WHERE id = ?`).run(id);
    if (result.changes === 0) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '数据源不存在'));
      return;
    }
    sendSuccess(req, res, { id, deleted: true });
  });

  router.delete('/sinks/:id', requireRole('admin', 'data_eng'), (req, res, next) => {
    const id = String(req.params.id);
    const result = db.sqlite.prepare(`DELETE FROM data_sinks WHERE id = ?`).run(id);
    if (result.changes === 0) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '回流通道不存在'));
      return;
    }
    sendSuccess(req, res, { id, deleted: true });
  });

  router.get('/events', (req, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT e.*, s.name AS sink_name, s.target_table, r.run_no
         FROM data_sink_events e
         JOIN data_sinks s ON s.id = e.sink_id
         LEFT JOIN eval_runs r ON r.id = e.run_id
         ORDER BY e.created_at DESC, e.rowid DESC
         LIMIT 50`,
      )
      .all() as Array<Record<string, unknown>>;

    const events: DataSinkEvent[] = rows.map((r) => ({
      id: String(r.id),
      sinkId: String(r.sink_id),
      sinkName: String(r.sink_name),
      targetTable: String(r.target_table),
      runId: String(r.run_id),
      runNo: r.run_no ? String(r.run_no) : undefined,
      eventType: String(r.event_type),
      status: r.status as DataSinkEvent['status'],
      httpStatus: r.http_status !== null ? Number(r.http_status) : null,
      payload: safeJsonParse<DataPlatformWideEvent>(String(r.payload_json), {} as DataPlatformWideEvent),
      responseText: r.response_text ? String(r.response_text) : null,
      retryCount: Number(r.retry_count ?? 0),
      createdAt: String(r.created_at),
      deliveredAt: r.delivered_at ? String(r.delivered_at) : null,
    }));
    sendSuccess(req, res, events);
  });

  router.post('/events/:id/retry', requireRole('admin', 'data_eng'), async (req, res, next) => {
    try {
      const updated = await retrySinkEvent(db, String(req.params.id));
      if (!updated) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '投递事件不存在'));
        return;
      }
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/warehouse', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM mock_dataplatform_warehouse ORDER BY ingested_at DESC, rowid DESC LIMIT 50`)
      .all() as Array<Record<string, unknown>>;

    const records: MockDataPlatformRecord[] = rows.map((r) => ({
      id: String(r.id),
      targetTable: String(r.target_table),
      eventId: String(r.event_id),
      projectCode: String(r.project_code),
      targetVersion: String(r.target_version),
      datasetCode: String(r.dataset_code),
      lineageSnapshotId: String(r.lineage_snapshot_id),
      overallScore: Number(r.overall_score),
      passRate: Number(r.pass_rate),
      p95LatencyMs: Number(r.p95_latency_ms),
      gateVerdict: r.gate_verdict as MockDataPlatformRecord['gateVerdict'],
      payload: safeJsonParse<DataPlatformWideEvent>(String(r.payload_json), {} as DataPlatformWideEvent),
      ingestedAt: String(r.ingested_at),
    }));
    sendSuccess(req, res, records);
  });

  router.get('/telemetry', (req, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT t.*, p.code AS project_code, p.name AS project_name
         FROM telemetry_traces t
         JOIN projects p ON p.id = t.project_id
         ORDER BY t.created_at DESC, t.rowid DESC
         LIMIT 50`,
      )
      .all() as Array<Record<string, unknown>>;

    const traces: TelemetryTrace[] = rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      projectCode: String(r.project_code),
      projectName: String(r.project_name),
      traceId: String(r.trace_id),
      version: String(r.version),
      input: safeJsonParse(String(r.input_json), {}),
      output: safeJsonParse(String(r.output_json), {}),
      latencyMs: Number(r.latency_ms),
      userFeedback: r.user_feedback as TelemetryTrace['userFeedback'],
      metadata: safeJsonParse(String(r.metadata_json ?? '{}'), {}),
      promotedDatasetId: r.promoted_dataset_id ? String(r.promoted_dataset_id) : null,
      createdAt: String(r.created_at),
    }));
    sendSuccess(req, res, traces);
  });

  router.post(
    '/telemetry/:id/promote',
    validateBody(promoteTelemetrySchema),
    (req, res, next) => {
      const traceId = String(req.params.id);
      const trace = db.sqlite
        .prepare(`SELECT * FROM telemetry_traces WHERE id = ?`)
        .get(traceId) as Record<string, unknown> | undefined;
      if (!trace) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '线上样本记录不存在'));
        return;
      }

      const body = req.body as ReturnType<typeof promoteTelemetrySchema.parse>;
      const ds = db.sqlite
        .prepare(`SELECT id FROM datasets WHERE id = ?`)
        .get(body.datasetId) as { id: string } | undefined;
      if (!ds) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '目标评测数据集不存在'));
        return;
      }

      const now = nowIso();
      const caseId = genId('case');
      const externalId = `TEL-${String(trace.trace_id).slice(-8)}`;
      db.sqlite
        .prepare(
          `INSERT INTO dataset_cases (
            id, dataset_id, external_id, input_json, expected_json, context_text, tags_json, difficulty, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(dataset_id, external_id) DO UPDATE SET
            expected_json = excluded.expected_json,
            tags_json = excluded.tags_json,
            difficulty = excluded.difficulty`,
        )
        .run(
          caseId,
          ds.id,
          externalId,
          String(trace.input_json),
          JSON.stringify(body.expected),
          `来自线上反馈回流 traceId=${trace.trace_id} (version=${trace.version})`,
          JSON.stringify(body.tags),
          body.difficulty,
          now,
        );

      db.sqlite
        .prepare(`UPDATE telemetry_traces SET promoted_dataset_id = ? WHERE id = ?`)
        .run(ds.id, String(trace.id));
      db.sqlite.prepare(`UPDATE datasets SET updated_at = ? WHERE id = ?`).run(now, ds.id);

      sendSuccess(req, res, { caseId, externalId, datasetId: ds.id }, 201);
    },
  );

  return router;
}
