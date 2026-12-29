import { Router } from 'express';
import { z } from 'zod';
import {
  ERROR_CODES,
  createUserSchema,
  loginSchema,
  type AuditLogEntry,
  type UserRole,
} from '@evalmesh/shared';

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
import { genId, nowIso } from '../utils/id.js';

export function createAuthRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/status', (req, res) => {
    sendSuccess(req, res, {
      requireAuth: process.env.EVALMESH_REQUIRE_AUTH === 'true',
      seedDemo: process.env.EVALMESH_SEED_DEMO !== 'false',
      version: '2.1.0',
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

  router.get('/users', (req, res) => {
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

  router.get('/audit-logs', (req, res) => {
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
      version: '2.1.0',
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
