import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES, type UserAccount, type UserRole } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError } from './context.js';
import { genId, nowIso } from '../utils/id.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: UserAccount;
    }
  }
}

const DEFAULT_DEV_TOKEN_SECRET = 'evalmesh-dev-secret-change-in-prod-2026';

export function getTokenSecret(): string {
  return process.env.EVALMESH_JWT_SECRET?.trim() || DEFAULT_DEV_TOKEN_SECRET;
}

export function isUsingDefaultSecrets(): boolean {
  return (
    !process.env.EVALMESH_JWT_SECRET?.trim() ||
    process.env.EVALMESH_JWT_SECRET.trim() === DEFAULT_DEV_TOKEN_SECRET
  );
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin: [
    'project:manage',
    'project:rotate-key',
    'dataset:manage',
    'metric:manage',
    'run:execute',
    'datamesh:manage',
    'governance:manage',
    'user:manage',
    'audit:read',
  ],
  engineer: ['run:execute', 'dataset:read', 'compare:read', 'telemetry:promote'],
  qa: ['dataset:manage', 'metric:manage', 'run:execute', 'governance:manage', 'telemetry:promote'],
  data_eng: ['dataset:manage', 'datamesh:manage', 'telemetry:promote'],
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(12).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualHex = crypto.scryptSync(password, salt, 32).toString('hex');
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function signAuthToken(user: UserAccount): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  return `emtok.${payload}.${sig}`;
}

export function verifyAuthToken(
  token: string,
): { sub: string; username: string; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'emtok') return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      username: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function mapUserRow(row: Record<string, unknown>): UserAccount {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as UserRole,
    department: String(row.department),
    status: row.status as UserAccount['status'],
    createdAt: String(row.created_at),
  };
}

export function authContextMiddleware(db: EvalMeshDB) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    // Non-API paths (e.g. compiled React SPA & static assets when SERVE_STATIC_WEB=true) bypass API auth
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }

    const authHeader = req.header('authorization');

    // Optional dedicated Prometheus scrape token for /api/v1/metrics/prometheus
    const metricsToken = process.env.EVALMESH_METRICS_TOKEN?.trim();
    if (req.path === '/api/v1/metrics/prometheus' && metricsToken) {
      const provided =
        req.header('x-evalmesh-metrics-token')?.trim() ||
        (authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '');
      if (provided && provided === metricsToken) {
        next();
        return;
      }
    }

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const verified = verifyAuthToken(token);
      if (!verified) {
        next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '登录令牌无效或已过期，请重新登录'));
        return;
      }
      const row = db.sqlite
        .prepare(`SELECT * FROM users WHERE id = ? AND status = 'ACTIVE'`)
        .get(verified.sub) as Record<string, unknown> | undefined;
      if (!row) {
        next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '用户不存在或已停用'));
        return;
      }
      req.authUser = mapUserRow(row);
      next();
      return;
    }

    // Open API uses X-EvalMesh-Key; only health/ready/openapi/login/status are public routes
    if (
      req.path.startsWith('/api/v1/open') ||
      req.path === '/api/v1/health' ||
      req.path === '/api/v1/ready' ||
      req.path === '/api/v1/openapi.json' ||
      req.path === '/api/v1/auth/login' ||
      req.path === '/api/v1/auth/status'
    ) {
      next();
      return;
    }

    if (process.env.EVALMESH_REQUIRE_AUTH === 'true') {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '请先登录获取访问令牌'));
      return;
    }

    // Local dev convenience: default to admin actor when no Bearer token is provided
    req.authUser = {
      id: 'usr_admin',
      username: 'admin',
      displayName: '系统管理员',
      role: 'admin',
      department: '平台架构组',
      status: 'ACTIVE',
      createdAt: nowIso(),
    };
    next();
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      next(new AppError(401, ERROR_CODES.UNAUTHORIZED, '未登录访问'));
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      next(
        new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          `当前角色 (${user.role}) 无权限执行此操作，需要角色：${allowedRoles.join(' / ')}`,
        ),
      );
      return;
    }
    next();
  };
}

export function recordAuditLog(
  db: EvalMeshDB,
  entry: {
    actorUsername: string;
    actorRole: UserRole;
    action: string;
    resourceType: string;
    resourceId: string;
    summary: string;
    requestId: string;
  },
): void {
  db.sqlite
    .prepare(
      `INSERT INTO audit_logs (
        id, actor_username, actor_role, action, resource_type, resource_id, summary, request_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      genId('aud'),
      entry.actorUsername,
      entry.actorRole,
      entry.action,
      entry.resourceType,
      entry.resourceId,
      entry.summary,
      entry.requestId,
      nowIso(),
    );
}

export function autoAuditMiddleware(db: EvalMeshDB) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();
    if (!['POST', 'PATCH', 'DELETE'].includes(method)) {
      next();
      return;
    }

    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      if (req.path.startsWith('/api/v1/auth/login')) return;
      const actor = req.authUser ?? {
        username: req.openProject ? `open:${req.openProject.code}` : 'system',
        role: 'admin' as UserRole,
      };
      const segments = req.path.replace(/^\/api\/v1\//, '').split('/').filter(Boolean);
      const resourceType = segments[0] ?? 'system';
      const resourceId = segments[1] ?? '-';
      try {
        recordAuditLog(db, {
          actorUsername: actor.username,
          actorRole: actor.role,
          action: `${method} ${req.path}`,
          resourceType,
          resourceId,
          summary: `${actor.username} (${actor.role}) 执行 ${method} ${req.path}`,
          requestId: req.requestId ?? '-',
        });
      } catch {
        // never crash response lifecycle on audit insert
      }
    });

    next();
  };
}
