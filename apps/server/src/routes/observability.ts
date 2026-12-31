import fs from 'node:fs';
import { Router, type Request, type Response } from 'express';
import { ERROR_CODES } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { getActiveRunCount } from '../engine/runner.js';
import { sendSuccess } from '../middleware/context.js';

export const APP_VERSION = '3.5.0';

function checkDatabaseHealth(db: EvalMeshDB): {
  ok: boolean;
  dbSizeKb: number | null;
  error?: string;
} {
  try {
    const row = db.sqlite.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
    if (row?.ok !== 1) {
      return { ok: false, dbSizeKb: null, error: 'SQLite health query returned unexpected result' };
    }
    let dbSizeKb: number | null = null;
    if (db.dbPath && db.dbPath !== ':memory:' && fs.existsSync(db.dbPath)) {
      dbSizeKb = Math.round((fs.statSync(db.dbPath).size / 1024) * 10) / 10;
    }
    return { ok: true, dbSizeKb };
  } catch (err) {
    return {
      ok: false,
      dbSizeKb: null,
      error: err instanceof Error ? err.message : 'Database unavailable',
    };
  }
}

function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'EvalMesh-衡脉评测中台 OpenAPI',
      version: APP_VERSION,
      description:
        '通用 AI 应用 / 算法 / 微服务 / 数据服务评测与数据中台闭环控制平面 REST API 规范。',
    },
    servers: [{ url: '/api/v1', description: 'EvalMesh API v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'HMAC-Token',
          description: '通过 POST /auth/login 获取的平台用户访问令牌',
        },
        apiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-EvalMesh-Key',
          description: '项目专属 Open API Key，用于 CI/CD 质量门禁与线上 Telemetry 上报',
        },
      },
    },
    tags: [
      { name: 'Observability', description: '健康探活、就绪检查、Prometheus 监控与 OpenAPI' },
      { name: 'Auth & Backup', description: '登录认证、RBAC 成员管理、审计日志与配置备份恢复' },
      { name: 'Projects', description: '被测项目注册、协议适配与连通探测' },
      { name: 'Datasets', description: '评测集管理、用例增删改查、JSONL 导出与数据中台幂等同步' },
      { name: 'Metrics & Gates', description: '12 大评测算子与质量门禁规则' },
      { name: 'Runs & Compare', description: '异步/同步评测执行、多版本回归对比与报告导出' },
      { name: 'Data Mesh', description: '上游数据源、下游回流 Sink、Outbox 重试与 Telemetry 沉淀' },
      { name: 'Governance', description: '定时巡检计划与多渠道告警通知' },
      { name: 'Open API', description: '外部系统与 CI/CD 流水线免登录集成接口' },
    ],
    paths: {
      '/health': {
        get: {
          tags: ['Observability'],
          summary: '服务存活与数据库状态探活',
          responses: { '200': { description: '服务正常' }, '503': { description: '数据库异常' } },
        },
      },
      '/ready': {
        get: {
          tags: ['Observability'],
          summary: '生产就绪探针（校验 SQLite 读写与运行状态）',
          responses: { '200': { description: '就绪' }, '503': { description: '未就绪' } },
        },
      },
      '/metrics/prometheus': {
        get: {
          tags: ['Observability'],
          summary: '导出 Prometheus 文本格式监控指标',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'text/plain Prometheus metrics' } },
        },
      },
      '/openapi.json': {
        get: {
          tags: ['Observability'],
          summary: '获取当前实时 OpenAPI 3.0.3 规范文档',
          responses: { '200': { description: 'OpenAPI JSON' } },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth & Backup'],
          summary: '账号密码登录获取 Bearer Token',
          responses: { '200': { description: '登录成功' }, '401': { description: '凭据无效' } },
        },
      },
      '/auth/me': {
        get: {
          tags: ['Auth & Backup'],
          summary: '获取当前登录用户及权限列表',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '当前用户信息' } },
        },
      },
      '/auth/backup': {
        get: {
          tags: ['Auth & Backup'],
          summary: '导出脱敏全平台配置备份 JSON（仅 admin）',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '配置备份 JSON' }, '403': { description: '无权限' } },
        },
      },
      '/auth/restore': {
        post: {
          tags: ['Auth & Backup'],
          summary: '事务性幂等导入恢复平台配置备份 JSON（仅 admin）',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '恢复统计结果' }, '403': { description: '无权限' } },
        },
      },
      '/projects': {
        get: {
          tags: ['Projects'],
          summary: '查询接入项目列表（支持类型与关键字过滤）',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '项目列表' } },
        },
        post: {
          tags: ['Projects'],
          summary: '注册新接入项目（仅 admin）',
          security: [{ bearerAuth: [] }],
          responses: { '201': { description: '创建成功' } },
        },
      },
      '/projects/{id}/ping': {
        post: {
          tags: ['Projects'],
          summary: '实时探测项目目标接口连通性',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '探测结果' } },
        },
      },
      '/datasets': {
        get: {
          tags: ['Datasets'],
          summary: '查询评测数据集列表及关联执行次数',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '数据集列表' } },
        },
        post: {
          tags: ['Datasets'],
          summary: '创建评测数据集（admin / qa / data_eng）',
          security: [{ bearerAuth: [] }],
          responses: { '201': { description: '创建成功' } },
        },
      },
      '/datasets/{id}/sync': {
        post: {
          tags: ['Datasets'],
          summary: '从上游数据中台幂等同步最新样本并校验内容变更',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '同步结果与血缘快照' } },
        },
      },
      '/metrics': {
        get: {
          tags: ['Metrics & Gates'],
          summary: '查询全部内置与自定义评测指标算子',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '指标算子列表' } },
        },
      },
      '/gates': {
        get: {
          tags: ['Metrics & Gates'],
          summary: '查询质量门禁规则列表',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '门禁列表' } },
        },
      },
      '/runs': {
        get: {
          tags: ['Runs & Compare'],
          summary: '查询评测执行记录列表',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '评测记录' } },
        },
        post: {
          tags: ['Runs & Compare'],
          summary: '发起异步或同步评测任务（admin / engineer / qa）',
          security: [{ bearerAuth: [] }],
          responses: { '201': { description: '评测任务已创建' } },
        },
      },
      '/runs/compare': {
        get: {
          tags: ['Runs & Compare'],
          summary: '基线版本 vs 候选版本多维度 A/B 回归对比',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '对比分析报告' } },
        },
      },
      '/runs/{id}/export': {
        get: {
          tags: ['Runs & Compare'],
          summary: '导出单次评测报告（Markdown / JSON / CSV）',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '导出报告内容' } },
        },
      },
      '/datamesh/events': {
        get: {
          tags: ['Data Mesh'],
          summary: '查询数据中台 Outbox 宽表回流事件记录',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '事件列表' } },
        },
      },
      '/governance/schedules': {
        get: {
          tags: ['Governance'],
          summary: '查询定时巡检计划列表',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: '巡检计划列表' } },
        },
      },
      '/open/gate-check': {
        post: {
          tags: ['Open API'],
          summary: 'CI/CD 流水线质量门禁同步裁决接口（通过 X-EvalMesh-Key 鉴权）',
          security: [{ apiKeyAuth: [] }],
          responses: { '200': { description: '门禁裁决结果 (PASS / WARN / BLOCK)' } },
        },
      },
      '/open/telemetry': {
        post: {
          tags: ['Open API'],
          summary: '线上真实流量与 Badcase 上报接口（通过 X-EvalMesh-Key 鉴权）',
          security: [{ apiKeyAuth: [] }],
          responses: { '201': { description: '上报成功' } },
        },
      },
      '/open/trimesh/riskshield-samples': {
        post: {
          tags: ['Open API'],
          summary: '三大中台联动：接收 RiskShield 安全风控中台推送的红队攻击/误报样本（支持 X-RiskShield-Signature 或 X-EvalMesh-Key）',
          security: [{ apiKeyAuth: [] }],
          responses: { '201': { description: '红队样本已进入线上反馈池' } },
        },
      },
      '/open/metrics/export': {
        get: {
          tags: ['Open API'],
          summary: '导出数仓评测指标宽表 JSON/CSV',
          security: [{ apiKeyAuth: [] }, { bearerAuth: [] }],
          responses: { '200': { description: '评测宽表数据' } },
        },
      },
    },
  };
}

export function createObservabilityRouter(db: EvalMeshDB): Router {
  const router = Router();

  const handleHealth = (req: Request, res: Response) => {
    const dbCheck = checkDatabaseHealth(db);
    const mem = process.memoryUsage();
    const payload = {
      service: 'EvalMesh-衡脉评测中台',
      status: dbCheck.ok ? 'UP' : 'DOWN',
      db: dbCheck.ok ? 'OK' : 'ERROR',
      dbSizeKb: dbCheck.dbSizeKb,
      version: APP_VERSION,
      uptimeSec: Math.round(process.uptime()),
      activeRuns: getActiveRunCount(),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      ...(dbCheck.error ? { dbError: dbCheck.error } : {}),
    };

    if (!dbCheck.ok) {
      res.status(503).json({
        code: ERROR_CODES.INTERNAL_ERROR,
        message: '服务健康检查失败：数据库连接不可用',
        data: payload,
        requestId: req.requestId,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    sendSuccess(req, res, payload);
  };

  router.get('/health', handleHealth);
  router.get('/ready', handleHealth);

  router.get('/openapi.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).json(buildOpenApiSpec());
  });

  router.get('/metrics/prometheus', (_req, res) => {
    const projectRows = db.sqlite
      .prepare(`SELECT status, COUNT(*) AS cnt FROM projects GROUP BY status`)
      .all() as Array<{ status: string; cnt: number }>;
    const projectsTotal = projectRows.reduce((acc, r) => acc + Number(r.cnt), 0);

    const datasetsTotal = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS cnt FROM datasets`).get() as { cnt: number }).cnt,
    );
    const casesTotal = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS cnt FROM dataset_cases`).get() as { cnt: number }).cnt,
    );

    const runVerdicts = db.sqlite
      .prepare(`SELECT gate_verdict, COUNT(*) AS cnt FROM eval_runs GROUP BY gate_verdict`)
      .all() as Array<{ gate_verdict: string; cnt: number }>;
    const runsTotal = runVerdicts.reduce((acc, r) => acc + Number(r.cnt), 0);

    const completedStats = db.sqlite
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN gate_verdict = 'PASS' THEN 1 ELSE 0 END) AS passed
         FROM eval_runs WHERE status = 'COMPLETED'`,
      )
      .get() as { total: number; passed: number | null };
    const gatePassRate =
      completedStats.total > 0
        ? Math.round((Number(completedStats.passed ?? 0) / completedStats.total) * 10000) / 100
        : 0;

    const sinkEvents = db.sqlite
      .prepare(`SELECT status, COUNT(*) AS cnt FROM data_sink_events GROUP BY status`)
      .all() as Array<{ status: string; cnt: number }>;

    const mem = process.memoryUsage();
    const lines: string[] = [
      '# HELP evalmesh_info EvalMesh platform build metadata',
      '# TYPE evalmesh_info gauge',
      `evalmesh_info{version="${APP_VERSION}",node="${process.version}"} 1`,
      '# HELP evalmesh_projects_total Total number of registered projects',
      '# TYPE evalmesh_projects_total gauge',
      `evalmesh_projects_total ${projectsTotal}`,
      '# HELP evalmesh_datasets_total Total number of evaluation datasets',
      '# TYPE evalmesh_datasets_total gauge',
      `evalmesh_datasets_total ${datasetsTotal}`,
      '# HELP evalmesh_cases_total Total number of evaluation test cases',
      '# TYPE evalmesh_cases_total gauge',
      `evalmesh_cases_total ${casesTotal}`,
      '# HELP evalmesh_runs_total Total number of evaluation runs',
      '# TYPE evalmesh_runs_total gauge',
      `evalmesh_runs_total ${runsTotal}`,
      '# HELP evalmesh_runs_by_verdict Evaluation runs grouped by gate verdict',
      '# TYPE evalmesh_runs_by_verdict gauge',
    ];

    for (const r of runVerdicts) {
      lines.push(`evalmesh_runs_by_verdict{verdict="${r.gate_verdict}"} ${Number(r.cnt)}`);
    }

    lines.push(
      '# HELP evalmesh_runs_active Currently running evaluation jobs',
      '# TYPE evalmesh_runs_active gauge',
      `evalmesh_runs_active ${getActiveRunCount()}`,
      '# HELP evalmesh_gate_pass_rate Completed evaluation gate pass rate percentage (0-100)',
      '# TYPE evalmesh_gate_pass_rate gauge',
      `evalmesh_gate_pass_rate ${gatePassRate}`,
      '# HELP evalmesh_sink_events_total Data Mesh Outbox sink events grouped by status',
      '# TYPE evalmesh_sink_events_total gauge',
    );

    for (const s of sinkEvents) {
      lines.push(`evalmesh_sink_events_total{status="${s.status}"} ${Number(s.cnt)}`);
    }

    lines.push(
      '# HELP evalmesh_process_resident_memory_bytes Node.js resident set size in bytes',
      '# TYPE evalmesh_process_resident_memory_bytes gauge',
      `evalmesh_process_resident_memory_bytes ${mem.rss}`,
      '# HELP evalmesh_uptime_seconds Process uptime in seconds',
      '# TYPE evalmesh_uptime_seconds counter',
      `evalmesh_uptime_seconds ${Math.round(process.uptime())}`,
    );

    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(`${lines.join('\n')}\n`);
  });

  return router;
}
