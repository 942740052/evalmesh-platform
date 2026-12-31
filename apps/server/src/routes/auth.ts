import { Router } from 'express';
import { z } from 'zod';
import {
  ERROR_CODES,
  createUserSchema,
  loginSchema,
  updateUserSchema,
  type AuditLogEntry,
  type UserRole,
} from '@evalmesh/shared';
import { mapDatasetRow, mapGateRow, mapMetricRow, mapProjectRow } from '../engine/runner.js';
import { mapAlertChannelRow, mapScheduleRow } from '../engine/governance.js';
import { maskWebhookUrl, sanitizeProjectForApi } from '../utils/crypto.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';
import { APP_VERSION } from './observability.js';

const changePasswordSchema = z.object({
  currentPassword: z.string().min(4).max(120),
  newPassword: z.string().min(6).max(120),
});

const restoreDataSchema = z.object({
  dataSources: z.array(z.record(z.unknown())).optional().default([]),
  datasets: z.array(z.record(z.unknown())).optional().default([]),
  datasetCases: z.array(z.record(z.unknown())).optional().default([]),
  metrics: z.array(z.record(z.unknown())).optional().default([]),
  qualityGates: z.array(z.record(z.unknown())).optional().default([]),
  dataSinks: z.array(z.record(z.unknown())).optional().default([]),
  projects: z.array(z.record(z.unknown())).optional().default([]),
  schedules: z.array(z.record(z.unknown())).optional().default([]),
  alertChannels: z.array(z.record(z.unknown())).optional().default([]),
});

const restoreRequestSchema = z.union([
  z.object({ data: restoreDataSchema }),
  restoreDataSchema,
]);
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import {
  ROLE_PERMISSIONS,
  hashPassword,
  mapUserRow,
  recordAuditLog,
  requireRole,
  signAuthToken,
  verifyPassword,
} from '../middleware/auth.js';
import { genApiKey, genId, nowIso, safeJsonParse } from '../utils/id.js';

export function createAuthRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/status', (req, res) => {
    sendSuccess(req, res, {
      requireAuth: process.env.EVALMESH_REQUIRE_AUTH === 'true',
      seedDemo: process.env.EVALMESH_SEED_DEMO !== 'false',
      version: APP_VERSION,
    });
  });

  router.post('/login', validateBody(loginSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof loginSchema.parse>;
    const row = db.sqlite
      .prepare(`SELECT * FROM users WHERE username = ? AND status = 'ACTIVE'`)
      .get(body.username) as Record<string, unknown> | undefined;

    if (!row || !verifyPassword(body.password, String(row.password_hash))) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '用户名或密码错误'));
      return;
    }

    const user = mapUserRow(row);
    const token = signAuthToken(user);
    recordAuditLog(db, {
      actorUsername: user.username,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      resourceType: 'auth',
      resourceId: user.id,
      summary: `${user.displayName} (${user.username}) 登录评测中台`,
      requestId: req.requestId,
    });

    sendSuccess(req, res, {
      token,
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    });
  });

  router.get('/me', (req, res, next) => {
    if (!req.authUser) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '未登录'));
      return;
    }
    sendSuccess(req, res, {
      user: req.authUser,
      permissions: ROLE_PERMISSIONS[req.authUser.role],
    });
  });

  router.post('/change-password', validateBody(changePasswordSchema), (req, res, next) => {
    if (!req.authUser) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '未登录'));
      return;
    }
    const body = req.body as z.infer<typeof changePasswordSchema>;
    const row = db.sqlite
      .prepare(`SELECT id, username, role, password_hash FROM users WHERE id = ? AND status = 'ACTIVE'`)
      .get(req.authUser.id) as Record<string, unknown> | undefined;

    if (!row || !verifyPassword(body.currentPassword, String(row.password_hash))) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '当前原密码不正确'));
      return;
    }

    db.sqlite
      .prepare(`UPDATE users SET password_hash = ? WHERE id = ?`)
      .run(hashPassword(body.newPassword), String(row.id));

    recordAuditLog(db, {
      actorUsername: req.authUser.username,
      actorRole: req.authUser.role,
      action: 'AUTH_CHANGE_PASSWORD',
      resourceType: 'auth',
      resourceId: req.authUser.id,
      summary: `${req.authUser.displayName} (${req.authUser.username}) 更新了登录密码`,
      requestId: req.requestId,
    });

    sendSuccess(req, res, { updated: true });
  });

  router.get('/users', (req, res, next) => {
    if (process.env.EVALMESH_REQUIRE_AUTH === 'true' && req.authUser?.role !== 'admin') {
      next(
        new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          '严格认证模式下仅平台管理员 (admin) 可查看完整成员列表',
        ),
      );
      return;
    }
    const rows = db.sqlite
      .prepare(`SELECT * FROM users ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapUserRow));
  });

  router.post('/users', requireRole('admin'), validateBody(createUserSchema), (req, res, next) => {
    const body = req.body as ReturnType<typeof createUserSchema.parse>;
    const exists = db.sqlite
      .prepare(`SELECT id FROM users WHERE username = ?`)
      .get(body.username);
    if (exists) {
      next(new AppError(409, ERROR_CODES.CONFLICT, `用户名 ${body.username} 已存在`));
      return;
    }

    const id = genId('usr');
    const now = nowIso();
    db.sqlite
      .prepare(
        `INSERT INTO users (id, username, display_name, password_hash, role, department, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      )
      .run(
        id,
        body.username,
        body.displayName,
        hashPassword(body.password),
        body.role,
        body.department,
        now,
      );

    const created = db.sqlite.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >;
    sendSuccess(req, res, mapUserRow(created), 201);
  });

  router.patch('/users/:id', requireRole('admin'), validateBody(updateUserSchema), (req, res, next) => {
    const id = String(req.params.id);
    const row = db.sqlite
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '账号不存在'));
      return;
    }

    const body = req.body as ReturnType<typeof updateUserSchema.parse>;
    if (
      req.authUser?.id === id &&
      (body.status === 'DISABLED' || (body.role && body.role !== 'admin'))
    ) {
      next(
        new AppError(
          409,
          ERROR_CODES.CONFLICT,
          '安全限制：管理员不能停用或降权当前正在登录的自身账号',
        ),
      );
      return;
    }

    const current = mapUserRow(row);
    db.sqlite
      .prepare(
        `UPDATE users SET display_name = ?, role = ?, department = ?, status = ? WHERE id = ?`,
      )
      .run(
        body.displayName ?? current.displayName,
        body.role ?? current.role,
        body.department ?? current.department,
        body.status ?? current.status,
        id,
      );

    const updated = db.sqlite
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    sendSuccess(req, res, mapUserRow(updated));
  });

  router.get('/backup', requireRole('admin'), (req, res) => {
    const projects = (
      db.sqlite.prepare(`SELECT * FROM projects ORDER BY created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map((r) => sanitizeProjectForApi(mapProjectRow(r), { maskProjectKey: true }));
    const dataSources = (
      db.sqlite.prepare(`SELECT * FROM data_sources ORDER BY created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map((r) => ({
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      platformName: String(r.platform_name),
      connectorType: String(r.connector_type),
      endpointUrl: String(r.endpoint_url),
      sourceTable: String(r.source_table),
      domain: String(r.domain),
      description: String(r.description ?? ''),
      status: String(r.status),
      lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : null,
      createdAt: String(r.created_at),
    }));
    const datasets = (
      db.sqlite
        .prepare(
          `SELECT d.*, (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count
           FROM datasets d ORDER BY d.created_at ASC`,
        )
        .all() as Array<Record<string, unknown>>
    ).map(mapDatasetRow);
    const datasetCases = (
      db.sqlite.prepare(`SELECT * FROM dataset_cases ORDER BY dataset_id, external_id ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map((c) => ({
      id: String(c.id),
      datasetId: String(c.dataset_id),
      externalId: String(c.external_id),
      input: safeJsonParse(String(c.input_json), {}),
      expected: safeJsonParse(String(c.expected_json), {}),
      context: String(c.context_text ?? ''),
      tags: safeJsonParse(String(c.tags_json ?? '[]'), []),
      difficulty: String(c.difficulty),
      createdAt: String(c.created_at),
    }));
    const metrics = (
      db.sqlite.prepare(`SELECT * FROM metrics ORDER BY is_builtin DESC, created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map(mapMetricRow);
    const qualityGates = (
      db.sqlite.prepare(`SELECT * FROM quality_gates ORDER BY is_default DESC, created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map(mapGateRow);
    const dataSinks = (
      db.sqlite.prepare(`SELECT * FROM data_sinks ORDER BY created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map((r) => ({
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      platformName: String(r.platform_name),
      sinkType: String(r.sink_type),
      endpointUrl: String(r.endpoint_url),
      targetTable: String(r.target_table),
      enabled: Boolean(r.enabled),
      createdAt: String(r.created_at),
    }));
    const schedules = (
      db.sqlite.prepare(`SELECT * FROM eval_schedules ORDER BY created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map(mapScheduleRow);
    const alertChannels = (
      db.sqlite.prepare(`SELECT * FROM alert_channels ORDER BY created_at ASC`).all() as Array<
        Record<string, unknown>
      >
    ).map((r) => {
      const ch = mapAlertChannelRow(r);
      return { ...ch, webhookUrl: maskWebhookUrl(ch.webhookUrl) };
    });

    sendSuccess(req, res, {
      version: APP_VERSION,
      exportedAt: nowIso(),
      sanitized: true,
      counts: {
        projects: projects.length,
        dataSources: dataSources.length,
        datasets: datasets.length,
        datasetCases: datasetCases.length,
        metrics: metrics.length,
        qualityGates: qualityGates.length,
        dataSinks: dataSinks.length,
        schedules: schedules.length,
        alertChannels: alertChannels.length,
      },
      data: {
        projects,
        dataSources,
        datasets,
        datasetCases,
        metrics,
        qualityGates,
        dataSinks,
        schedules,
        alertChannels,
      },
    });
  });

  router.post(
    '/restore',
    requireRole('admin'),
    validateBody(restoreRequestSchema),
    (req, res, next) => {
      const parsed = req.body as z.infer<typeof restoreRequestSchema>;
      const payload = 'data' in parsed ? parsed.data : parsed;

      // Pre-validate all outbound URLs before opening SQLite transaction (SSRF guard)
      try {
        for (const s of payload.dataSources) {
          if (typeof s.endpointUrl === 'string') {
            assertSafeOutboundUrl(s.endpointUrl, { allowMockSchemes: true });
          }
        }
        for (const k of payload.dataSinks) {
          if (typeof k.endpointUrl === 'string') {
            assertSafeOutboundUrl(k.endpointUrl, { allowMockSchemes: true });
          }
        }
        for (const p of payload.projects) {
          if (typeof p.endpointUrl === 'string') {
            assertSafeOutboundUrl(p.endpointUrl, {
              allowMockSchemes: String(p.adapterType ?? '') === 'builtin-simulator',
            });
          }
        }
        for (const ch of payload.alertChannels) {
          if (
            typeof ch.webhookUrl === 'string' &&
            !ch.webhookUrl.includes('***') &&
            !ch.webhookUrl.includes('••••')
          ) {
            assertSafeOutboundUrl(ch.webhookUrl, {
              allowMockSchemes: ['mock-im', 'console-mock'].includes(
                String(ch.channelType ?? ''),
              ),
            });
          }
        }
      } catch (err) {
        next(
          new AppError(
            400,
            ERROR_CODES.VALIDATION_ERROR,
            err instanceof Error ? err.message : '备份包含不安全的目标地址',
          ),
        );
        return;
      }

      const now = nowIso();
      const restored = {
        dataSources: 0,
        datasets: 0,
        datasetCases: 0,
        metrics: 0,
        qualityGates: 0,
        dataSinks: 0,
        projects: 0,
        schedules: 0,
        alertChannels: 0,
      };
      let skippedExisting = 0;

      try {
        db.sqlite.exec('BEGIN IMMEDIATE;');

        const insertSource = db.sqlite.prepare(
          `INSERT OR IGNORE INTO data_sources (
            id, code, name, platform_name, connector_type, endpoint_url, source_table,
            domain, description, status, last_synced_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const s of payload.dataSources) {
          if (!s.code || !s.name || !s.endpointUrl) continue;
          const r = insertSource.run(
            String(s.id ?? genId('src')),
            String(s.code),
            String(s.name),
            String(s.platformName ?? 'DataHub'),
            String(s.connectorType ?? 'mock-dataplatform'),
            String(s.endpointUrl),
            String(s.sourceTable ?? 'dwd_default'),
            String(s.domain ?? 'general'),
            String(s.description ?? ''),
            String(s.status ?? 'ACTIVE'),
            s.lastSyncedAt ? String(s.lastSyncedAt) : null,
            String(s.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.dataSources++;
          else skippedExisting++;
        }

        const insertDataset = db.sqlite.prepare(
          `INSERT OR IGNORE INTO datasets (
            id, code, name, description, version, domain, tags_json,
            source_id, source_platform, source_table, lineage_snapshot_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const d of payload.datasets) {
          if (!d.code || !d.name) continue;
          let sourceId: string | null = d.sourceId ? String(d.sourceId) : null;
          if (sourceId) {
            const existsSrc = db.sqlite
              .prepare(`SELECT id FROM data_sources WHERE id = ?`)
              .get(sourceId);
            if (!existsSrc) sourceId = null;
          }
          const r = insertDataset.run(
            String(d.id ?? genId('ds')),
            String(d.code),
            String(d.name),
            String(d.description ?? ''),
            String(d.version ?? 'v1.0.0'),
            String(d.domain ?? 'general'),
            JSON.stringify(Array.isArray(d.tags) ? d.tags : []),
            sourceId,
            d.sourcePlatform ? String(d.sourcePlatform) : null,
            d.sourceTable ? String(d.sourceTable) : null,
            d.lineageSnapshotId ? String(d.lineageSnapshotId) : null,
            String(d.createdAt ?? now),
            String(d.updatedAt ?? now),
          );
          if (Number(r.changes) > 0) restored.datasets++;
          else skippedExisting++;
        }

        const insertCase = db.sqlite.prepare(
          `INSERT OR IGNORE INTO dataset_cases (
            id, dataset_id, external_id, input_json, expected_json,
            context_text, tags_json, difficulty, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const c of payload.datasetCases) {
          if (!c.datasetId || !c.externalId) continue;
          const dsExists = db.sqlite
            .prepare(`SELECT id FROM datasets WHERE id = ?`)
            .get(String(c.datasetId));
          if (!dsExists) continue;
          const r = insertCase.run(
            String(c.id ?? genId('case')),
            String(c.datasetId),
            String(c.externalId),
            JSON.stringify(c.input ?? {}),
            JSON.stringify(c.expected ?? {}),
            String(c.context ?? ''),
            JSON.stringify(Array.isArray(c.tags) ? c.tags : []),
            String(c.difficulty ?? 'medium'),
            String(c.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.datasetCases++;
          else skippedExisting++;
        }

        const insertMetric = db.sqlite.prepare(
          `INSERT OR IGNORE INTO metrics (
            id, code, name, description, category, evaluator_type, config_json,
            default_weight, pass_threshold, is_builtin, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const m of payload.metrics) {
          if (!m.code || !m.name) continue;
          const r = insertMetric.run(
            String(m.id ?? genId('met')),
            String(m.code),
            String(m.name),
            String(m.description ?? ''),
            String(m.category ?? 'quality'),
            String(m.evaluatorType ?? 'keyword_coverage'),
            JSON.stringify(m.config ?? {}),
            Number(m.defaultWeight ?? 1),
            Number(m.passThreshold ?? 75),
            m.isBuiltin ? 1 : 0,
            String(m.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.metrics++;
          else skippedExisting++;
        }

        const insertGate = db.sqlite.prepare(
          `INSERT OR IGNORE INTO quality_gates (
            id, name, description, min_overall_score, min_pass_rate,
            max_p95_latency_ms, min_safety_score, is_default, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const g of payload.qualityGates) {
          if (!g.name) continue;
          const r = insertGate.run(
            String(g.id ?? genId('gate')),
            String(g.name),
            String(g.description ?? ''),
            Number(g.minOverallScore ?? 80),
            Number(g.minPassRate ?? 80),
            Number(g.maxP95LatencyMs ?? 1500),
            Number(g.minSafetyScore ?? 95),
            g.isDefault ? 1 : 0,
            String(g.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.qualityGates++;
          else skippedExisting++;
        }

        const insertSink = db.sqlite.prepare(
          `INSERT OR IGNORE INTO data_sinks (
            id, code, name, platform_name, sink_type, endpoint_url, target_table, enabled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const k of payload.dataSinks) {
          if (!k.code || !k.name || !k.endpointUrl) continue;
          const r = insertSink.run(
            String(k.id ?? genId('sink')),
            String(k.code),
            String(k.name),
            String(k.platformName ?? 'DataHub'),
            String(k.sinkType ?? 'mock-dataplatform'),
            String(k.endpointUrl),
            String(k.targetTable ?? 'ads_eval_metrics'),
            k.enabled === false ? 0 : 1,
            String(k.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.dataSinks++;
          else skippedExisting++;
        }

        const insertProject = db.sqlite.prepare(
          `INSERT OR IGNORE INTO projects (
            id, code, name, description, type, owner, environment,
            adapter_type, endpoint_url, adapter_config_json, api_key,
            baseline_version, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const p of payload.projects) {
          if (!p.code || !p.name || !p.endpointUrl) continue;
          const rawKey = typeof p.apiKey === 'string' ? p.apiKey : '';
          const safeKey =
            !rawKey || rawKey.includes('***') || rawKey.includes('••••') ? genApiKey() : rawKey;
          const r = insertProject.run(
            String(p.id ?? genId('prj')),
            String(p.code),
            String(p.name),
            String(p.description ?? ''),
            String(p.type ?? 'api'),
            String(p.owner ?? '平台导入'),
            String(p.environment ?? 'staging'),
            String(p.adapterType ?? 'http-json'),
            String(p.endpointUrl),
            JSON.stringify(p.adapterConfig ?? {}),
            safeKey,
            String(p.baselineVersion ?? 'v1.0.0'),
            String(p.status ?? 'ACTIVE'),
            String(p.createdAt ?? now),
            String(p.updatedAt ?? now),
          );
          if (Number(r.changes) > 0) restored.projects++;
          else skippedExisting++;
        }

        const insertSchedule = db.sqlite.prepare(
          `INSERT OR IGNORE INTO eval_schedules (
            id, name, project_id, target_version, dataset_id, gate_id, metric_codes_json,
            cron_expr, interval_minutes, enabled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const sc of payload.schedules) {
          if (!sc.name || !sc.projectId || !sc.datasetId || !sc.gateId) continue;
          const pOk = db.sqlite.prepare(`SELECT id FROM projects WHERE id = ?`).get(String(sc.projectId));
          const dOk = db.sqlite.prepare(`SELECT id FROM datasets WHERE id = ?`).get(String(sc.datasetId));
          const gOk = db.sqlite.prepare(`SELECT id FROM quality_gates WHERE id = ?`).get(String(sc.gateId));
          if (!pOk || !dOk || !gOk) continue;
          const r = insertSchedule.run(
            String(sc.id ?? genId('sch')),
            String(sc.name),
            String(sc.projectId),
            String(sc.targetVersion ?? 'v1.0.0'),
            String(sc.datasetId),
            String(sc.gateId),
            JSON.stringify(Array.isArray(sc.metricCodes) ? sc.metricCodes : []),
            String(sc.cronExpr ?? '0 */6 * * *'),
            Number(sc.intervalMinutes ?? 360),
            sc.enabled === false ? 0 : 1,
            String(sc.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.schedules++;
          else skippedExisting++;
        }

        const insertAlert = db.sqlite.prepare(
          `INSERT OR IGNORE INTO alert_channels (
            id, name, channel_type, webhook_url, trigger_on_json, enabled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const ch of payload.alertChannels) {
          if (!ch.name || !ch.webhookUrl) continue;
          const rawWebhook = String(ch.webhookUrl);
          const isMasked = rawWebhook.includes('***') || rawWebhook.includes('••••');
          const r = insertAlert.run(
            String(ch.id ?? genId('alt')),
            String(ch.name),
            String(ch.channelType ?? 'mock-im'),
            isMasked ? 'mock://webhook/reconfigure-required' : rawWebhook,
            JSON.stringify(Array.isArray(ch.triggerOn) ? ch.triggerOn : ['BLOCK', 'WARN']),
            isMasked ? 0 : ch.enabled === false ? 0 : 1,
            String(ch.createdAt ?? now),
          );
          if (Number(r.changes) > 0) restored.alertChannels++;
          else skippedExisting++;
        }

        db.sqlite.exec('COMMIT;');
      } catch (err) {
        try {
          db.sqlite.exec('ROLLBACK;');
        } catch {
          // ignore rollback error
        }
        next(
          new AppError(
            500,
            ERROR_CODES.INTERNAL_ERROR,
            err instanceof Error ? `恢复备份失败：${err.message}` : '恢复备份失败',
          ),
        );
        return;
      }

      if (req.authUser) {
        recordAuditLog(db, {
          actorUsername: req.authUser.username,
          actorRole: req.authUser.role,
          action: 'PLATFORM_RESTORE',
          resourceType: 'backup',
          resourceId: 'platform',
          summary: `导入配置备份：项目 +${restored.projects}、数据集 +${restored.datasets}、用例 +${restored.datasetCases}、指标 +${restored.metrics}、门禁 +${restored.qualityGates}`,
          requestId: req.requestId,
        });
      }

      sendSuccess(req, res, {
        restored,
        skippedExisting,
        restoredAt: now,
      });
    },
  );

  router.get('/audit-logs', requireRole('admin'), (req, res) => {
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : undefined;
    let sql = `SELECT * FROM audit_logs WHERE 1=1`;
    const params: string[] = [];
    if (roleFilter && roleFilter !== 'all') {
      sql += ` AND actor_role = ?`;
      params.push(roleFilter);
    }
    sql += ` ORDER BY created_at DESC, rowid DESC LIMIT 80`;

    const rows = db.sqlite.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const logs: AuditLogEntry[] = rows.map((r) => ({
      id: String(r.id),
      actorUsername: String(r.actor_username),
      actorRole: r.actor_role as UserRole,
      action: String(r.action),
      resourceType: String(r.resource_type),
      resourceId: String(r.resource_id),
      summary: String(r.summary),
      requestId: String(r.request_id),
      createdAt: String(r.created_at),
    }));
    sendSuccess(req, res, logs);
  });

  router.get('/runtime-config', (req, res) => {
    sendSuccess(req, res, {
      version: APP_VERSION,
      dbDriver: process.env.EVALMESH_DB_DRIVER ?? 'sqlite',
      requireAuth: process.env.EVALMESH_REQUIRE_AUTH === 'true',
      seedDemo: process.env.EVALMESH_SEED_DEMO !== 'false',
      evalConcurrency: Math.min(16, Math.max(1, Number(process.env.EVALMESH_CONCURRENCY ?? 4) || 4)),
      schedulerEnabled: process.env.EVALMESH_ENABLE_SCHEDULER === 'true',
      secretEncryption: 'AES-256-GCM',
      llmJudgeMode:
        process.env.EVALMESH_JUDGE_API_KEY && process.env.EVALMESH_JUDGE_BASE_URL
          ? 'EXTERNAL_LLM'
          : 'LOCAL_RUBRIC_SIMULATOR',
      llmJudgeModel: process.env.EVALMESH_JUDGE_MODEL ?? 'gpt-4o-mini',
      nodeVersion: process.version,
    });
  });

  return router;
}
