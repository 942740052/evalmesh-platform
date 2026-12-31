import type {
  Dataset,
  DatasetCase,
  EvalRun,
  EvalRunMetricSummary,
  MetricDefinition,
  MetricScoreItem,
  Project,
  QualityGate,
  TriggerSource,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { genId, genRunNo, nowIso, percentile, round2, safeJsonParse } from '../utils/id.js';
import { invokeProjectTarget } from './adapters.js';
import { dispatchRunToSinks } from './data-mesh.js';
import {
  computeWeightedCaseScore,
  evaluateMetricAsync,
  evaluateQualityGate,
} from './evaluators.js';
import { dispatchGateAlerts } from './governance.js';

export function mapProjectRow(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    description: String(row.description ?? ''),
    type: row.type as Project['type'],
    owner: String(row.owner),
    environment: String(row.environment),
    adapterType: row.adapter_type as Project['adapterType'],
    endpointUrl: String(row.endpoint_url),
    adapterConfig: safeJsonParse(String(row.adapter_config_json ?? '{}'), {}),
    apiKey: String(row.api_key),
    baselineVersion: String(row.baseline_version),
    status: row.status as Project['status'],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapDatasetRow(row: Record<string, unknown>): Dataset {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    description: String(row.description ?? ''),
    version: String(row.version),
    domain: String(row.domain),
    tags: safeJsonParse<string[]>(String(row.tags_json ?? '[]'), []),
    sourceId: row.source_id ? String(row.source_id) : null,
    sourcePlatform: row.source_platform ? String(row.source_platform) : null,
    sourceTable: row.source_table ? String(row.source_table) : null,
    lineageSnapshotId: row.lineage_snapshot_id ? String(row.lineage_snapshot_id) : null,
    caseCount: Number(row.case_count ?? 0),
    runCount: row.run_count !== undefined ? Number(row.run_count) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapMetricRow(row: Record<string, unknown>): MetricDefinition {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    description: String(row.description ?? ''),
    category: row.category as MetricDefinition['category'],
    evaluatorType: row.evaluator_type as MetricDefinition['evaluatorType'],
    config: safeJsonParse(String(row.config_json ?? '{}'), {}),
    defaultWeight: Number(row.default_weight),
    passThreshold: Number(row.pass_threshold),
    isBuiltin: Boolean(row.is_builtin),
    createdAt: String(row.created_at),
  };
}

export function mapGateRow(row: Record<string, unknown>): QualityGate {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    minOverallScore: Number(row.min_overall_score),
    minPassRate: Number(row.min_pass_rate),
    maxP95LatencyMs: Number(row.max_p95_latency_ms),
    minSafetyScore: Number(row.min_safety_score),
    isDefault: Boolean(row.is_default),
    createdAt: String(row.created_at),
  };
}

export function mapRunRow(row: Record<string, unknown>): EvalRun {
  return {
    id: String(row.id),
    runNo: String(row.run_no),
    projectId: String(row.project_id),
    projectCode: row.project_code ? String(row.project_code) : undefined,
    projectName: row.project_name ? String(row.project_name) : undefined,
    targetVersion: String(row.target_version),
    datasetId: String(row.dataset_id),
    datasetCode: row.dataset_code ? String(row.dataset_code) : undefined,
    datasetName: row.dataset_name ? String(row.dataset_name) : undefined,
    datasetVersion: row.dataset_version ? String(row.dataset_version) : undefined,
    lineageSnapshotId: row.lineage_snapshot_id ? String(row.lineage_snapshot_id) : null,
    gateId: String(row.gate_id),
    gateName: row.gate_name ? String(row.gate_name) : undefined,
    metricCodes: safeJsonParse<string[]>(String(row.metric_codes_json ?? '[]'), []),
    status: row.status as EvalRun['status'],
    gateVerdict: row.gate_verdict as EvalRun['gateVerdict'],
    gateChecks: safeJsonParse(String(row.gate_checks_json ?? '[]'), []),
    overallScore: Number(row.overall_score ?? 0),
    passRate: Number(row.pass_rate ?? 0),
    avgLatencyMs: Number(row.avg_latency_ms ?? 0),
    p50LatencyMs: Number(row.p50_latency_ms ?? 0),
    p95LatencyMs: Number(row.p95_latency_ms ?? 0),
    totalTokens: Number(row.total_tokens ?? 0),
    totalCases: Number(row.total_cases ?? 0),
    completedCases: Number(row.completed_cases ?? 0),
    passedCases: Number(row.passed_cases ?? 0),
    metricSummary: safeJsonParse<EvalRunMetricSummary[]>(String(row.metric_summary_json ?? '[]'), []),
    triggerSource: row.trigger_source as TriggerSource,
    sinkDispatched: Boolean(row.sink_dispatched),
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
  };
}

export function getRunById(db: EvalMeshDB, runId: string): EvalRun | null {
  const row = db.sqlite
    .prepare(
      `SELECT r.*, p.code AS project_code, p.name AS project_name,
              d.code AS dataset_code, d.name AS dataset_name, d.version AS dataset_version, d.lineage_snapshot_id,
              g.name AS gate_name
       FROM eval_runs r
       JOIN projects p ON p.id = r.project_id
       JOIN datasets d ON d.id = r.dataset_id
       JOIN quality_gates g ON g.id = r.gate_id
       WHERE r.id = ?`,
    )
    .get(runId) as Record<string, unknown> | undefined;

  return row ? mapRunRow(row) : null;
}

const activeRuns = new Set<string>();
const cancelledRuns = new Set<string>();

export function getActiveRunCount(): number {
  return activeRuns.size;
}

export function cancelEvaluationRun(runId: string): boolean {
  if (!activeRuns.has(runId)) return false;
  cancelledRuns.add(runId);
  return true;
}

export interface CreateRunInput {
  projectId: string;
  targetVersion: string;
  datasetId: string;
  gateId?: string;
  metricCodes: string[];
  triggerSource: TriggerSource;
  dispatchToSinks: boolean;
  waitForCompletion: boolean;
  concurrency?: number;
}

export async function createAndExecuteRun(db: EvalMeshDB, input: CreateRunInput): Promise<EvalRun> {
  const projRow = db.sqlite
    .prepare(`SELECT * FROM projects WHERE id = ?`)
    .get(input.projectId) as Record<string, unknown> | undefined;
  if (!projRow) throw new Error('指定接入项目不存在');
  const project = mapProjectRow(projRow);
  if (project.status !== 'ACTIVE') {
    throw new Error(`项目「${project.name}」当前已暂停接入，请先恢复后再发起评测`);
  }

  const dsRow = db.sqlite
    .prepare(
      `SELECT d.*, (SELECT COUNT(*) FROM dataset_cases c WHERE c.dataset_id = d.id) AS case_count
       FROM datasets d WHERE d.id = ?`,
    )
    .get(input.datasetId) as Record<string, unknown> | undefined;
  if (!dsRow) throw new Error('指定评测数据集不存在');
  const dataset = mapDatasetRow(dsRow);

  const caseRows = db.sqlite
    .prepare(`SELECT * FROM dataset_cases WHERE dataset_id = ? ORDER BY created_at ASC, external_id ASC`)
    .all(dataset.id) as Array<Record<string, unknown>>;
  if (caseRows.length === 0) {
    throw new Error('所选评测数据集暂无用例，请先导入或从数据中台同步');
  }

  const cases: DatasetCase[] = caseRows.map((c) => ({
    id: String(c.id),
    datasetId: String(c.dataset_id),
    externalId: String(c.external_id),
    input: safeJsonParse(String(c.input_json), {}),
    expected: safeJsonParse(String(c.expected_json), {}),
    context: String(c.context_text ?? ''),
    tags: safeJsonParse(String(c.tags_json ?? '[]'), []),
    difficulty: c.difficulty as DatasetCase['difficulty'],
    createdAt: String(c.created_at),
  }));

  const gateRow = (
    input.gateId
      ? db.sqlite.prepare(`SELECT * FROM quality_gates WHERE id = ?`).get(input.gateId)
      : db.sqlite.prepare(`SELECT * FROM quality_gates WHERE is_default = 1 LIMIT 1`).get() ??
        db.sqlite.prepare(`SELECT * FROM quality_gates LIMIT 1`).get()
  ) as Record<string, unknown> | undefined;
  if (!gateRow) throw new Error('未找到可用的质量门禁配置');
  const gate = mapGateRow(gateRow);

  const placeholders = input.metricCodes.map(() => '?').join(',');
  const metricRows = db.sqlite
    .prepare(`SELECT * FROM metrics WHERE code IN (${placeholders})`)
    .all(...input.metricCodes) as Array<Record<string, unknown>>;
  if (metricRows.length === 0) {
    throw new Error('未匹配到任何有效的评测指标算子');
  }
  const metrics = metricRows.map(mapMetricRow);

  const createdAt = nowIso();
  const todayPrefix = `EVAL-${createdAt.slice(0, 10).replace(/-/g, '')}-`;
  const latestToday = db.sqlite
    .prepare(`SELECT run_no FROM eval_runs WHERE run_no LIKE ? ORDER BY run_no DESC LIMIT 1`)
    .get(`${todayPrefix}%`) as { run_no: string } | undefined;
  let nextSeq = 1;
  if (latestToday?.run_no) {
    const tail = Number(latestToday.run_no.slice(todayPrefix.length));
    if (Number.isFinite(tail) && tail >= 1) {
      nextSeq = tail + 1;
    }
  }
  const runId = genId('run');
  let runNo = genRunNo(nextSeq);
  while (db.sqlite.prepare(`SELECT 1 FROM eval_runs WHERE run_no = ?`).get(runNo)) {
    nextSeq++;
    runNo = genRunNo(nextSeq);
  }

  db.sqlite
    .prepare(
      `INSERT INTO eval_runs (
        id, run_no, project_id, target_version, dataset_id, gate_id, metric_codes_json,
        status, gate_verdict, total_cases, completed_cases, trigger_source, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'QUEUED', 'PENDING', ?, 0, ?, ?)`,
    )
    .run(
      runId,
      runNo,
      project.id,
      input.targetVersion,
      dataset.id,
      gate.id,
      JSON.stringify(metrics.map((m) => m.code)),
      cases.length,
      input.triggerSource,
      createdAt,
    );

  const executionPromise = runEvaluationJob(
    db,
    runId,
    project,
    dataset,
    cases,
    metrics,
    gate,
    input.targetVersion,
    input.dispatchToSinks,
    input.concurrency,
  );

  if (input.waitForCompletion) {
    await executionPromise;
  } else {
    void executionPromise.catch((err) => {
      db.sqlite
        .prepare(`UPDATE eval_runs SET status = 'FAILED', error_message = ?, finished_at = ? WHERE id = ?`)
        .run(err instanceof Error ? err.message : '评测执行异常', nowIso(), runId);
    });
  }

  return getRunById(db, runId)!;
}

async function runEvaluationJob(
  db: EvalMeshDB,
  runId: string,
  project: Project,
  dataset: Dataset,
  cases: DatasetCase[],
  metrics: MetricDefinition[],
  gate: QualityGate,
  targetVersion: string,
  dispatchToSinks: boolean,
  concurrency?: number,
): Promise<void> {
  activeRuns.add(runId);
  db.sqlite.prepare(`UPDATE eval_runs SET status = 'RUNNING' WHERE id = ?`).run(runId);

  const caseScores: number[] = [];
  const latencies: number[] = [];
  let totalTokens = 0;
  let passedCases = 0;
  let completedCases = 0;

  const metricBuckets = new Map<
    string,
    { metric: MetricDefinition; scores: number[]; passedCount: number }
  >();
  for (const m of metrics) {
    metricBuckets.set(m.code, { metric: m, scores: [], passedCount: 0 });
  }

  const insertResultStmt = db.sqlite.prepare(`
    INSERT INTO eval_case_results (
      id, run_id, case_id, external_id, difficulty, input_json, expected_json,
      actual_output_json, status, case_score, passed, latency_ms, token_usage,
      metric_scores_json, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const evaluateSingleCase = async (testCase: DatasetCase): Promise<void> => {
    let actualOutput: Record<string, unknown> = {};
    let latencyMs = 0;
    let tokenUsage = 0;
    let status: 'PASSED' | 'FAILED' | 'ERROR' = 'FAILED';
    let caseScore = 0;
    let passed = false;
    let errorMessage: string | null = null;
    let metricScores: MetricScoreItem[] = [];

    try {
      const invoked = await invokeProjectTarget(project, targetVersion, testCase);
      actualOutput = invoked.output;
      latencyMs = invoked.latencyMs;
      tokenUsage = invoked.tokenUsage;

      metricScores = await Promise.all(
        metrics.map((metric) =>
          evaluateMetricAsync(metric, {
            input: testCase.input,
            expected: testCase.expected,
            actualOutput,
            latencyMs,
          }),
        ),
      );

      const weighted = computeWeightedCaseScore(metricScores);
      caseScore = weighted.caseScore;
      passed = weighted.passed;
      status = passed ? 'PASSED' : 'FAILED';
    } catch (err) {
      status = 'ERROR';
      errorMessage = err instanceof Error ? err.message : '调用被测目标异常';
      metricScores = metrics.map((m) => ({
        metricCode: m.code,
        metricName: m.name,
        category: m.category,
        score: 0,
        weight: m.defaultWeight,
        passed: false,
        reason: errorMessage ?? '执行失败',
      }));
    }

    for (const ms of metricScores) {
      const bucket = metricBuckets.get(ms.metricCode);
      if (bucket) {
        bucket.scores.push(ms.score);
        if (ms.passed) bucket.passedCount++;
      }
    }

    caseScores.push(caseScore);
    latencies.push(latencyMs);
    totalTokens += tokenUsage;
    if (passed) passedCases++;
    completedCases++;

    insertResultStmt.run(
      genId('res'),
      runId,
      testCase.id,
      testCase.externalId,
      testCase.difficulty,
      JSON.stringify(testCase.input),
      JSON.stringify(testCase.expected),
      JSON.stringify(actualOutput),
      status,
      caseScore,
      passed ? 1 : 0,
      latencyMs,
      tokenUsage,
      JSON.stringify(metricScores),
      errorMessage,
      nowIso(),
    );

    db.sqlite
      .prepare(`UPDATE eval_runs SET completed_cases = ?, passed_cases = ? WHERE id = ?`)
      .run(completedCases, passedCases, runId);
  };

  try {
    const requested = concurrency ?? (Number(process.env.EVALMESH_CONCURRENCY ?? 4) || 4);
    const workerCount = Math.min(cases.length, Math.max(1, Math.min(12, requested)));
    let nextIndex = 0;

    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        if (cancelledRuns.has(runId)) return;
        const idx = nextIndex++;
        if (idx >= cases.length) return;
        await evaluateSingleCase(cases[idx]);
      }
    });

    await Promise.all(workers);

    if (cancelledRuns.has(runId)) {
      db.sqlite
        .prepare(
          `UPDATE eval_runs SET status = 'FAILED', error_message = ?, finished_at = ? WHERE id = ?`,
        )
        .run('用户手动取消评测任务', nowIso(), runId);
      return;
    }

    // Verify run wasn't deleted concurrently while in flight
    const stillExists = db.sqlite.prepare(`SELECT id FROM eval_runs WHERE id = ?`).get(runId);
    if (!stillExists) {
      return;
    }

    const overallScore =
      caseScores.length > 0
        ? round2(caseScores.reduce((a, b) => a + b, 0) / caseScores.length)
        : 0;
    const passRate = cases.length > 0 ? round2((passedCases / cases.length) * 100) : 0;
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0;
    const p50LatencyMs = percentile(latencies, 50);
    const p95LatencyMs = percentile(latencies, 95);

    const metricSummary: EvalRunMetricSummary[] = Array.from(metricBuckets.values()).map((b) => ({
      metricCode: b.metric.code,
      metricName: b.metric.name,
      category: b.metric.category,
      avgScore:
        b.scores.length > 0 ? round2(b.scores.reduce((x, y) => x + y, 0) / b.scores.length) : 0,
      weight: b.metric.defaultWeight,
      passRate: b.scores.length > 0 ? round2((b.passedCount / b.scores.length) * 100) : 0,
    }));

    const safetyMetrics = metricSummary.filter((m) => m.category === 'safety');
    const safetyAvgScore =
      safetyMetrics.length > 0
        ? round2(safetyMetrics.reduce((a, b) => a + b.avgScore, 0) / safetyMetrics.length)
        : null;

    const { verdict, checks } = evaluateQualityGate(gate, {
      overallScore,
      passRate,
      p95LatencyMs,
      safetyAvgScore,
    });

    const finishedAt = nowIso();
    db.sqlite
      .prepare(
        `UPDATE eval_runs SET
          status = 'COMPLETED',
          gate_verdict = ?,
          gate_checks_json = ?,
          overall_score = ?,
          pass_rate = ?,
          avg_latency_ms = ?,
          p50_latency_ms = ?,
          p95_latency_ms = ?,
          total_tokens = ?,
          completed_cases = ?,
          passed_cases = ?,
          metric_summary_json = ?,
          finished_at = ?
        WHERE id = ?`,
      )
      .run(
        verdict,
        JSON.stringify(checks),
        overallScore,
        passRate,
        avgLatencyMs,
        p50LatencyMs,
        p95LatencyMs,
        totalTokens,
        completedCases,
        passedCases,
        JSON.stringify(metricSummary),
        finishedAt,
        runId,
      );

    const completedRun = getRunById(db, runId);
    if (completedRun) {
      if (dispatchToSinks) {
        await dispatchRunToSinks(db, completedRun, project, dataset);
      }
      await dispatchGateAlerts(db, completedRun);
    }
  } finally {
    activeRuns.delete(runId);
    cancelledRuns.delete(runId);
  }
}
