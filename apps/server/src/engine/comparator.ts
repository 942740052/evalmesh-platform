import type { CaseCompareItem, EvalCaseResult, RunComparison } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { round2, safeJsonParse } from '../utils/id.js';
import { getRunById } from './runner.js';

function previewObj(obj: Record<string, unknown>): string {
  for (const k of ['query', 'answer', 'decision', 'product', 'text']) {
    if (typeof obj[k] === 'string') return String(obj[k]).slice(0, 120);
  }
  return JSON.stringify(obj).slice(0, 120);
}

function fetchCaseResults(db: EvalMeshDB, runId: string): EvalCaseResult[] {
  const rows = db.sqlite
    .prepare(`SELECT * FROM eval_case_results WHERE run_id = ? ORDER BY external_id ASC`)
    .all(runId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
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
}

export function compareEvalRuns(
  db: EvalMeshDB,
  baselineRunId: string,
  candidateRunId: string,
): RunComparison | null {
  const baselineRun = getRunById(db, baselineRunId);
  const candidateRun = getRunById(db, candidateRunId);
  if (!baselineRun || !candidateRun) return null;

  const baseResults = fetchCaseResults(db, baselineRunId);
  const candResults = fetchCaseResults(db, candidateRunId);

  const baseMap = new Map(baseResults.map((r) => [r.externalId, r]));
  const candMap = new Map(candResults.map((r) => [r.externalId, r]));
  const allExternalIds = Array.from(new Set([...baseMap.keys(), ...candMap.keys()])).sort();

  let improvedCount = 0;
  let regressedCount = 0;
  let unchangedCount = 0;

  const caseDiffs: CaseCompareItem[] = [];
  for (const extId of allExternalIds) {
    const b = baseMap.get(extId);
    const c = candMap.get(extId);
    if (!b || !c) continue;

    const scoreDelta = round2(c.caseScore - b.caseScore);
    const latencyDeltaMs = c.latencyMs - b.latencyMs;

    let status: CaseCompareItem['status'] = 'UNCHANGED';
    if (scoreDelta >= 2 || (!b.passed && c.passed)) {
      status = 'IMPROVED';
      improvedCount++;
    } else if (scoreDelta <= -2 || (b.passed && !c.passed)) {
      status = 'REGRESSED';
      regressedCount++;
    } else {
      unchangedCount++;
    }

    caseDiffs.push({
      caseId: c.caseId,
      externalId: extId,
      inputPreview: previewObj(c.input),
      baselineScore: b.caseScore,
      candidateScore: c.caseScore,
      scoreDelta,
      baselineLatencyMs: b.latencyMs,
      candidateLatencyMs: c.latencyMs,
      latencyDeltaMs,
      baselinePassed: b.passed,
      candidatePassed: c.passed,
      status,
      baselineOutputPreview: previewObj(b.actualOutput),
      candidateOutputPreview: previewObj(c.actualOutput),
    });
  }

  const metricMap = new Map<string, { name: string; base: number; cand: number }>();
  for (const m of baselineRun.metricSummary) {
    metricMap.set(m.metricCode, { name: m.metricName, base: m.avgScore, cand: 0 });
  }
  for (const m of candidateRun.metricSummary) {
    const existing = metricMap.get(m.metricCode);
    if (existing) {
      existing.cand = m.avgScore;
    } else {
      metricMap.set(m.metricCode, { name: m.metricName, base: 0, cand: m.avgScore });
    }
  }

  const metricDeltas = Array.from(metricMap.entries()).map(([metricCode, v]) => ({
    metricCode,
    metricName: v.name,
    baselineScore: v.base,
    candidateScore: v.cand,
    delta: round2(v.cand - v.base),
  }));

  const overallScoreDelta = round2(candidateRun.overallScore - baselineRun.overallScore);
  const passRateDelta = round2(candidateRun.passRate - baselineRun.passRate);
  const avgLatencyDeltaMs = candidateRun.avgLatencyMs - baselineRun.avgLatencyMs;
  const p95LatencyDeltaMs = candidateRun.p95LatencyMs - baselineRun.p95LatencyMs;

  let recommendation: RunComparison['summary']['recommendation'] = 'REVIEW_NEEDED';
  let recommendationReason = '';

  if (candidateRun.gateVerdict === 'BLOCK' || overallScoreDelta <= -5 || regressedCount > improvedCount + 1) {
    recommendation = 'BLOCK_RELEASE';
    recommendationReason = `候选版本 ${candidateRun.targetVersion} 门禁状态为 ${candidateRun.gateVerdict}，存在 ${regressedCount} 条退化用例（综合分变化 ${overallScoreDelta >= 0 ? '+' : ''}${overallScoreDelta}），建议阻断发布并定位 Bad Case。`;
  } else if (candidateRun.gateVerdict === 'PASS' && overallScoreDelta >= 0 && regressedCount === 0) {
    recommendation = 'APPROVE_RELEASE';
    recommendationReason = `候选版本 ${candidateRun.targetVersion} 通过全部质量门禁，综合分提升 ${overallScoreDelta >= 0 ? '+' : ''}${overallScoreDelta}，无退化用例，建议放行上线。`;
  } else {
    recommendation = 'REVIEW_NEEDED';
    recommendationReason = `候选版本 ${candidateRun.targetVersion} 综合分变化 ${overallScoreDelta >= 0 ? '+' : ''}${overallScoreDelta}，包含 ${improvedCount} 条提升与 ${regressedCount} 条退化用例，建议人工复核退化明细后再决策。`;
  }

  return {
    baselineRun,
    candidateRun,
    summary: {
      overallScoreDelta,
      passRateDelta,
      avgLatencyDeltaMs,
      p95LatencyDeltaMs,
      improvedCount,
      regressedCount,
      unchangedCount,
      recommendation,
      recommendationReason,
    },
    metricDeltas,
    caseDiffs,
  };
}
