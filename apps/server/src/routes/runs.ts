import { Router } from 'express';
import { ERROR_CODES, createRunSchema, type EvalCaseResult } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { AppError, sendSuccess, validateBody } from '../middleware/context.js';
import { requireRole } from '../middleware/auth.js';
import { compareEvalRuns } from '../engine/comparator.js';
import { renderRunMarkdownReport } from '../engine/governance.js';
import {
  cancelEvaluationRun,
  createAndExecuteRun,
  getRunById,
  mapRunRow,
} from '../engine/runner.js';
import { nowIso, safeJsonParse } from '../utils/id.js';
import { sanitizeDownloadFilename } from '../utils/url-guard.js';

export function createRunsRouter(db: EvalMeshDB): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const verdict = typeof req.query.verdict === 'string' ? req.query.verdict : undefined;

    let sql = `
      SELECT r.*, p.code AS project_code, p.name AS project_name,
             d.code AS dataset_code, d.name AS dataset_name, d.version AS dataset_version, d.lineage_snapshot_id,
             g.name AS gate_name
      FROM eval_runs r
      JOIN projects p ON p.id = r.project_id
      JOIN datasets d ON d.id = r.dataset_id
      JOIN quality_gates g ON g.id = r.gate_id
      WHERE 1=1
    `;
    const params: string[] = [];
    if (projectId && projectId !== 'all') {
      sql += ` AND r.project_id = ?`;
      params.push(projectId);
    }
    if (verdict && verdict !== 'all') {
      sql += ` AND r.gate_verdict = ?`;
      params.push(verdict);
    }
    sql += ` ORDER BY r.created_at DESC, r.rowid DESC LIMIT 100`;

    const rows = db.sqlite.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    sendSuccess(req, res, rows.map(mapRunRow));
  });

  router.get('/compare', (req, res, next) => {
    const baselineRunId =
      typeof req.query.baselineRunId === 'string' ? req.query.baselineRunId : '';
    const candidateRunId =
      typeof req.query.candidateRunId === 'string' ? req.query.candidateRunId : '';

    if (!baselineRunId || !candidateRunId) {
      next(
        new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          '请同时指定 baselineRunId 与 candidateRunId',
        ),
      );
      return;
    }

    const comparison = compareEvalRuns(db, baselineRunId, candidateRunId);
    if (!comparison) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '指定的评测任务不存在'));
      return;
    }
    sendSuccess(req, res, comparison);
  });

  router.get('/:id', (req, res, next) => {
    const run = getRunById(db, String(req.params.id));
    if (!run) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在'));
      return;
    }

    const resultRows = db.sqlite
      .prepare(`SELECT * FROM eval_case_results WHERE run_id = ? ORDER BY external_id ASC`)
      .all(run.id) as Array<Record<string, unknown>>;

    const results: EvalCaseResult[] = resultRows.map((r) => ({
      id: String(r.id),
      runId: String(r.run_id),
      caseId: String(r.case_id),
      externalId: String(r.external_id),
      difficulty: r.difficulty as EvalCaseResult['difficulty'],
      input: safeJsonParse(String(r.input_json), {}),
      expected: safeJsonParse(String(r.expected_json), {}),
      actualOutput: safeJsonParse(String(r.actual_output_json), {}),
      status: r.status as EvalCaseResult['status'],
      caseScore: Number(r.case_score),
      passed: Boolean(r.passed),
      latencyMs: Number(r.latency_ms),
      tokenUsage: Number(r.token_usage),
      metricScores: safeJsonParse(String(r.metric_scores_json), []),
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdAt: String(r.created_at),
    }));

    sendSuccess(req, res, { ...run, results });
  });

  router.get('/:id/export', (req, res, next) => {
    const run = getRunById(db, String(req.params.id));
    if (!run) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在'));
      return;
    }

    const resultRows = db.sqlite
      .prepare(`SELECT * FROM eval_case_results WHERE run_id = ? ORDER BY external_id ASC`)
      .all(run.id) as Array<Record<string, unknown>>;

    const results: EvalCaseResult[] = resultRows.map((r) => ({
      id: String(r.id),
      runId: String(r.run_id),
      caseId: String(r.case_id),
      externalId: String(r.external_id),
      difficulty: r.difficulty as EvalCaseResult['difficulty'],
      input: safeJsonParse(String(r.input_json), {}),
      expected: safeJsonParse(String(r.expected_json), {}),
      actualOutput: safeJsonParse(String(r.actual_output_json), {}),
      status: r.status as EvalCaseResult['status'],
      caseScore: Number(r.case_score),
      passed: Boolean(r.passed),
      latencyMs: Number(r.latency_ms),
      tokenUsage: Number(r.token_usage),
      metricScores: safeJsonParse(String(r.metric_scores_json), []),
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdAt: String(r.created_at),
    }));

    const markdown = renderRunMarkdownReport({ ...run, results });
    const safeFilename = sanitizeDownloadFilename(`${run.runNo}-report.md`, 'report.md');
    if (req.query.format === 'json') {
      sendSuccess(req, res, { runNo: run.runNo, filename: safeFilename, markdown });
      return;
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.send(markdown);
  });

  router.post('/', requireRole('admin', 'engineer', 'qa'), validateBody(createRunSchema), async (req, res, next) => {
    try {
      const body = req.body as ReturnType<typeof createRunSchema.parse>;
      const run = await createAndExecuteRun(db, {
        projectId: body.projectId,
        targetVersion: body.targetVersion,
        datasetId: body.datasetId,
        gateId: body.gateId,
        metricCodes: body.metricCodes,
        triggerSource: body.triggerSource,
        dispatchToSinks: body.dispatchToSinks,
        waitForCompletion: body.waitForCompletion,
        concurrency: body.concurrency,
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

  router.post('/:id/cancel', requireRole('admin', 'engineer', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const run = getRunById(db, id);
    if (!run) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在'));
      return;
    }

    const cancelledActive = cancelEvaluationRun(id);
    if (!cancelledActive && (run.status === 'QUEUED' || run.status === 'RUNNING')) {
      db.sqlite
        .prepare(
          `UPDATE eval_runs SET status = 'FAILED', error_message = ?, finished_at = ? WHERE id = ?`,
        )
        .run('用户手动取消评测任务', nowIso(), id);
    }

    sendSuccess(req, res, { id, cancelled: true });
  });

  router.post('/:id/rerun', requireRole('admin', 'engineer', 'qa'), async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const original = getRunById(db, id);
      if (!original) {
        next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在'));
        return;
      }
      const body = (req.body ?? {}) as {
        waitForCompletion?: boolean;
        concurrency?: number;
        dispatchToSinks?: boolean;
      };
      const newRun = await createAndExecuteRun(db, {
        projectId: original.projectId,
        targetVersion: original.targetVersion,
        datasetId: original.datasetId,
        gateId: original.gateId,
        metricCodes: original.metricCodes,
        triggerSource: 'console',
        dispatchToSinks: body.dispatchToSinks ?? true,
        waitForCompletion: body.waitForCompletion ?? false,
        concurrency: body.concurrency,
      });
      sendSuccess(req, res, newRun, 201);
    } catch (err) {
      if (err instanceof Error) {
        next(new AppError(400, ERROR_CODES.VALIDATION_ERROR, err.message));
        return;
      }
      next(err);
    }
  });

  router.delete('/:id', requireRole('admin', 'qa'), (req, res, next) => {
    const id = String(req.params.id);
    const run = getRunById(db, id);
    if (!run) {
      next(new AppError(404, ERROR_CODES.NOT_FOUND, '评测任务不存在'));
      return;
    }
    cancelEvaluationRun(id);
    db.sqlite.prepare(`DELETE FROM eval_runs WHERE id = ?`).run(id);
    sendSuccess(req, res, { id, deleted: true });
  });

  return router;
}
