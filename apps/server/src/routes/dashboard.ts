import { Router } from 'express';
import type { DashboardOverview } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { sendSuccess } from '../middleware/context.js';
import { mapRunRow } from '../engine/runner.js';
import { round2 } from '../utils/id.js';

export function createDashboardRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/overview', (req, res) => {
    const totalProjects = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM projects`).get() as { c: number }).c,
    );
    const totalDatasets = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM datasets`).get() as { c: number }).c,
    );
    const totalCases = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM dataset_cases`).get() as { c: number }).c,
    );
    const totalRuns = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM eval_runs`).get() as { c: number }).c,
    );
    const telemetryCount = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM telemetry_traces`).get() as { c: number }).c,
    );

    const completedStats = db.sqlite
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN gate_verdict = 'PASS' THEN 1 ELSE 0 END) AS passed,
                AVG(overall_score) AS avg_score
         FROM eval_runs WHERE status = 'COMPLETED'`,
      )
      .get() as { total: number; passed: number | null; avg_score: number | null };

    const gatePassRate =
      completedStats.total > 0
        ? round2((Number(completedStats.passed ?? 0) / completedStats.total) * 100)
        : 0;
    const avgOverallScore = round2(Number(completedStats.avg_score ?? 0));

    const sinkStats = db.sqlite
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered,
                SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed
         FROM data_sink_events`,
      )
      .get() as { total: number; delivered: number | null; failed: number | null };

    const sinkDeliveryRate =
      sinkStats.total > 0
        ? round2((Number(sinkStats.delivered ?? 0) / sinkStats.total) * 100)
        : 100;

    const recentRunRows = db.sqlite
      .prepare(
        `SELECT r.*, p.code AS project_code, p.name AS project_name,
                d.code AS dataset_code, d.name AS dataset_name, d.version AS dataset_version, d.lineage_snapshot_id,
                g.name AS gate_name
         FROM eval_runs r
         JOIN projects p ON p.id = r.project_id
         JOIN datasets d ON d.id = r.dataset_id
         JOIN quality_gates g ON g.id = r.gate_id
         ORDER BY r.created_at DESC, r.rowid DESC
         LIMIT 12`,
      )
      .all() as Array<Record<string, unknown>>;

    const recentRuns = recentRunRows.map(mapRunRow);

    const scoreTrend = [...recentRuns]
      .filter((r) => r.status === 'COMPLETED')
      .reverse()
      .map((r) => ({
        runNo: r.runNo.slice(-4),
        projectName: r.projectName ?? r.projectId,
        targetVersion: r.targetVersion,
        overallScore: r.overallScore,
        passRate: r.passRate,
        avgLatencyMs: r.avgLatencyMs,
        gateVerdict: r.gateVerdict,
        createdAt: r.createdAt,
      }));

    const projectRows = db.sqlite
      .prepare(`SELECT * FROM projects ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;

    const projectHealth = projectRows.map((p) => {
      const latest = db.sqlite
        .prepare(
          `SELECT overall_score, pass_rate, gate_verdict
           FROM eval_runs
           WHERE project_id = ? AND status = 'COMPLETED'
           ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        )
        .get(String(p.id)) as Record<string, unknown> | undefined;

      const cnt = db.sqlite
        .prepare(`SELECT COUNT(*) AS c FROM eval_runs WHERE project_id = ?`)
        .get(String(p.id)) as { c: number };

      return {
        projectId: String(p.id),
        projectCode: String(p.code),
        projectName: String(p.name),
        projectType: p.type as DashboardOverview['projectHealth'][number]['projectType'],
        baselineVersion: String(p.baseline_version),
        latestScore: latest ? Number(latest.overall_score) : null,
        latestPassRate: latest ? Number(latest.pass_rate) : null,
        latestVerdict: latest
          ? (latest.gate_verdict as DashboardOverview['projectHealth'][number]['latestVerdict'])
          : null,
        runCount: Number(cnt.c),
      };
    });

    const upstreamSources = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM data_sources`).get() as { c: number }).c,
    );
    const downstreamSinks = Number(
      (db.sqlite.prepare(`SELECT COUNT(*) AS c FROM data_sinks`).get() as { c: number }).c,
    );
    const warehouseRows = Number(
      (
        db.sqlite.prepare(`SELECT COUNT(*) AS c FROM mock_dataplatform_warehouse`).get() as {
          c: number;
        }
      ).c,
    );

    const overview: DashboardOverview = {
      kpis: {
        totalProjects,
        totalDatasets,
        totalCases,
        totalRuns,
        gatePassRate,
        avgOverallScore,
        sinkDeliveryRate,
        telemetryCount,
      },
      scoreTrend,
      projectHealth,
      recentRuns: recentRuns.slice(0, 6),
      dataMeshSummary: {
        upstreamSources,
        downstreamSinks,
        deliveredEvents: Number(sinkStats.delivered ?? 0),
        failedEvents: Number(sinkStats.failed ?? 0),
        warehouseRows,
      },
    };

    sendSuccess(req, res, overview);
  });

  return router;
}
