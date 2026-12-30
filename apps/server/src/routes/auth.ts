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

const changePasswordSchema = z.object({
  currentPassword: z.string().min(4).max(120),
  newPassword: z.string().min(6).max(120),
});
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
import { genId, nowIso, safeJsonParse } from '../utils/id.js';

export function createAuthRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/status', (req, res) => {
    sendSuccess(req, res, {
      requireAuth: process.env.EVALMESH_REQUIRE_AUTH === 'true',
      seedDemo: process.env.EVALMESH_SEED_DEMO !== 'false',
      version: '3.3.0',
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
      version: '3.3.0',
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
      version: '3.3.0',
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
