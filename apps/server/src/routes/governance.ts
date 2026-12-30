import { Router } from 'express';
import {
  ERROR_CODES,
  createAlertChannelSchema,
  createScheduleSchema,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
import {
  mapAlertChannelRow,
  mapAlertLogRow,
  mapScheduleRow,
  testAlertChannel,
} from '../engine/governance.js';
import { createAndExecuteRun } from '../engine/runner.js';
import { genId, nowIso } from '../utils/id.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';

export function createGovernanceRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/schedules', (req, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT s.*, p.name AS project_name, d.name AS dataset_name
         FROM eval_schedules s
         JOIN projects p ON p.id = s.project_id
         JOIN datasets d ON d.id = s.dataset_id
         ORDER BY s.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapScheduleRow));
  });

  router.post('/schedules', requireRole('admin', 'qa'), validateBody(createScheduleSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createScheduleSchema.parse>;
    const gateId =
      body.gateId ||
      (
        db.sqlite.prepare(`SELECT id FROM quality_gates WHERE is_default = 1 LIMIT 1`).get() as
          | { id: string }
          | undefined
      )?.id ||
      (db.sqlite.prepare(`SELECT id FROM quality_gates LIMIT 1`).get() as { id: string } | undefined)
        ?.id;

    if (!gateId) {
      next(new AppError(400, ERROR_CODES.VALIDATION_ERROR, '未找到可用质量门禁'));
      return;
    }

    const id = genId('sch');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO eval_schedules (
          id, name, project_id, target_version, dataset_id, gate_id, metric_codes_json,
          cron_expr, interval_minutes, enabled, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        body.name,
        body.projectId,
        body.targetVersion,
        body.datasetId,
        gateId,
        JSON.stringify(body.metricCodes),
        body.cronExpr,
        body.intervalMinutes,
        body.enabled ? 1 : 0,
        now,
      );

    const created = db.sqlite
      .prepare(
        `SELECT s.*, p.name AS project_name, d.name AS dataset_name
         FROM eval_schedules s
         JOIN projects p ON p.id = s.project_id
         JOIN datasets d ON d.id = s.dataset_id
         WHERE s.id = ?`,
      )
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapScheduleRow(created), 201);
  });

  router.patch('/schedules/:id/toggle', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id, enabled FROM eval_schedules WHERE id = ?`)
      .get(id) as { id: string; enabled: number } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '定时巡检计划不存在'));
      return;
    }
    const nextEnabled = row.enabled ? 0 : 1;
    db.sqlite.prepare(`UPDATE eval_schedules SET enabled = ? WHERE id = ?`).run(nextEnabled, id);
    sendSuccess(req, res, { id, enabled: Boolean(nextEnabled) });
  });

  router.post('/schedules/:id/trigger', requireRole('admin', 'qa'), async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const row = db.sqlite
        .prepare(`SELECT * FROM eval_schedules WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!row) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '定时巡检计划不存在'));
        return;
      }
      const sched = mapScheduleRow(row);
      const run = await createAndExecuteRun(db, {
        projectId: sched.projectId,
        targetVersion: sched.targetVersion,
        datasetId: sched.datasetId,
        gateId: sched.gateId,
        metricCodes: sched.metricCodes,
        triggerSource: 'schedule',
        dispatchToSinks: true,
        waitForCompletion: true,
      });

      db.sqlite
        .prepare(
          `UPDATE eval_schedules SET last_run_id = ?, last_verdict = ?, last_triggered_at = ? WHERE id = ?`,
        )
        .run(run.id, run.gateVerdict, nowIso(), sched.id);

      sendSuccess(req, res, run, 201);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/schedules/:id', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const result = db.sqlite.prepare(`DELETE FROM eval_schedules WHERE id = ?`).run(id);
    if (result.changes === 0) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '定时巡检计划不存在'));
      return;
    }
    sendSuccess(req, res, { id, deleted: true });
  });

  router.get('/alerts/channels', (req, res) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM alert_channels ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapAlertChannelRow));
  });

  router.post('/alerts/channels', requireRole('admin', 'qa'), validateBody(createAlertChannelSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createAlertChannelSchema.parse>;
    try {
      assertSafeOutboundUrl(body.webhookUrl, {
        allowMockSchemes: body.channelType === 'mock-im',
      });
    } catch (err) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          err instanceof Error ? err.message : '非法 Webhook URL',
        ),
      );
      return;
    }
    const id = genId('alch');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO alert_channels (id, name, channel_type, webhook_url, trigger_on_json, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        body.name,
        body.channelType,
        body.webhookUrl,
        JSON.stringify(body.triggerOn),
        body.enabled ? 1 : 0,
        now,
      );
    const created = db.sqlite
      .prepare(`SELECT * FROM alert_channels WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapAlertChannelRow(created), 201);
  });

  router.patch('/alerts/channels/:id/toggle', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT id, enabled FROM alert_channels WHERE id = ?`)
      .get(id) as { id: string; enabled: number } | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '告警通道不存在'));
      return;
    }
    const nextEnabled = row.enabled ? 0 : 1;
    db.sqlite.prepare(`UPDATE alert_channels SET enabled = ? WHERE id = ?`).run(nextEnabled, id);
    sendSuccess(req, res, { id, enabled: Boolean(nextEnabled) });
  });

  router.post('/alerts/channels/:id/test', requireRole('admin', 'qa'), async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const row = db.sqlite
        .prepare(`SELECT * FROM alert_channels WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      if (!row) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '告警通道不存在'));
        return;
      }
      const result = await testAlertChannel(mapAlertChannelRow(row));
      sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/alerts/channels/:id', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const result = db.sqlite.prepare(`DELETE FROM alert_channels WHERE id = ?`).run(id);
    if (result.changes === 0) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '告警通道不存在'));
      return;
    }
    sendSuccess(req, res, { id, deleted: true });
  });

  router.get('/alerts/logs', (req, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT l.*, c.name AS channel_name, c.channel_type, r.run_no, p.name AS project_name
         FROM alert_logs l
         JOIN alert_channels c ON c.id = l.channel_id
         LEFT JOIN eval_runs r ON r.id = l.run_id
         LEFT JOIN projects p ON p.id = r.project_id
         ORDER BY l.created_at DESC, l.rowid DESC
         LIMIT 50`,
      )
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapAlertLogRow));
  });

  return router;
}
