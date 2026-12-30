import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  GitCompareArrows,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EvalRun, RunComparison } from '@evalmesh/shared';
import { api } from '../api/client';
import { EmptyState, PageHeader, ScorePill, VerdictBadge } from '../components/ui';

export function ComparePage({
  onToast,
}: {
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [baselineId, setBaselineId] = useState('');
  const [candidateId, setCandidateId] = useState('');
  const [comparison, setComparison] = useState<RunComparison | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const list = (await api.listRuns()).filter((r) => r.status === 'COMPLETED');
        setRuns(list);
        // Auto pick a nice default pair (same project)
        const csRuns = list.filter((r) => r.projectCode === 'proj_cs_rag');
        if (csRuns.length >= 2) {
          setBaselineId(csRuns[csRuns.length - 1].id);
          setCandidateId(csRuns[0].id);
        } else if (list.length >= 2) {
          setBaselineId(list[1].id);
          setCandidateId(list[0].id);
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : '加载评测记录失败', 'error');
      }
    })();
  }, []);

  useEffect(() => {
    if (!baselineId || !candidateId || baselineId === candidateId) return;
    setLoading(true);
    void api
      .compareRuns(baselineId, candidateId)
      .then(setComparison)
      .catch((err) => onToast(err instanceof Error ? err.message : '版本对比失败', 'error'))
      .finally(() => setLoading(false));
  }, [baselineId, candidateId]);

  const formatDelta = (val: number, suffix = '', invertGood = false) => {
    const isGood = invertGood ? val <= 0 : val >= 0;
    const sign = val > 0 ? '+' : '';
    return (
      <span
        className={`inline-flex items-center gap-0.5 font-mono text-sm font-bold tabular-nums ${
          val === 0 ? 'text-slate-500' : isGood ? 'text-emerald-600' : 'text-rose-600'
        }`}
      >
        {val !== 0 &&
          (val > 0 ? (
            <ArrowUpRight className="h-4 w-4" />
          ) : (
            <ArrowDownRight className="h-4 w-4" />
          ))}
        {sign}
        {val.toFixed(1)}
        {suffix}
      </span>
    );
  };

  return (
    <div>
      <PageHeader
        title="多版本对比与回归分析"
        description="对比基线版本 (Baseline) 与候选版本 (Candidate) 的多维指标增量、延迟分布及逐条用例退化情况，辅助上线决策"
      />

      {/* Selector Bar */}
      {runs.length < 2 ? (
        <EmptyState
          icon={GitCompareArrows}
          title="暂未满足双版本对比条件"
          description="多版本回归分析需要至少 2 次已完成的评测任务。请先在「评测执行中心」完成基线版本与候选版本的评测。"
        />
      ) : (
      <>
      <div className="mb-6 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs md:grid-cols-11 md:items-end">
        <div className="md:col-span-5">
          <label className="mb-1.5 block text-xs font-semibold text-slate-600">
            基线版本 (Baseline)
          </label>
          <select
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
          >
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                [{r.projectName}] {r.targetVersion} · {r.runNo} (分 {r.overallScore.toFixed(1)})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-center md:col-span-1">
          <div className="rounded-full bg-indigo-50 p-2 text-indigo-600">
            <GitCompareArrows className="h-4 w-4" />
          </div>
        </div>

        <div className="md:col-span-5">
          <label className="mb-1.5 block text-xs font-semibold text-indigo-700">
            候选版本 (Candidate)
          </label>
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-xs font-medium text-slate-900"
          >
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                [{r.projectName}] {r.targetVersion} · {r.runNo} (分 {r.overallScore.toFixed(1)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && (
        <div className="p-10 text-center text-xs text-slate-500">正在计算双版本回归差异...</div>
      )}

      {!loading && comparison && (
        <div className="space-y-6">
          {/* Release Recommendation Banner */}
          <div
            className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              comparison.summary.recommendation === 'APPROVE_RELEASE'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : comparison.summary.recommendation === 'BLOCK_RELEASE'
                  ? 'border-rose-200 bg-rose-50/80 text-rose-900'
                  : 'border-amber-200 bg-amber-50/80 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-3">
              {comparison.summary.recommendation === 'APPROVE_RELEASE' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : comparison.summary.recommendation === 'BLOCK_RELEASE' ? (
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              )}
              <div>
                <div className="text-sm font-bold">
                  发布决策建议：
                  {comparison.summary.recommendation === 'APPROVE_RELEASE'
                    ? '建议放行上线 (APPROVE)'
                    : comparison.summary.recommendation === 'BLOCK_RELEASE'
                      ? '建议阻断发布 (BLOCK)'
                      : '需人工复核退化明细 (REVIEW)'}
                </div>
                <p className="mt-0.5 text-xs opacity-90">{comparison.summary.recommendationReason}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs">
              <VerdictBadge verdict={comparison.baselineRun.gateVerdict} />
              <span className="opacity-50">→</span>
              <VerdictBadge verdict={comparison.candidateRun.gateVerdict} />
            </div>
          </div>

          {/* Delta KPI Row */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="text-xs text-slate-500">综合得分变化</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {comparison.baselineRun.overallScore.toFixed(1)} →{' '}
                  {comparison.candidateRun.overallScore.toFixed(1)}
                </span>
                {formatDelta(comparison.summary.overallScoreDelta)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="text-xs text-slate-500">通过率变化</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {comparison.baselineRun.passRate.toFixed(1)}% →{' '}
                  {comparison.candidateRun.passRate.toFixed(1)}%
                </span>
                {formatDelta(comparison.summary.passRateDelta, '%')}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="text-xs text-slate-500">P95 延迟变化 (越低越好)</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {comparison.baselineRun.p95LatencyMs} → {comparison.candidateRun.p95LatencyMs} ms
                </span>
                {formatDelta(comparison.summary.p95LatencyDeltaMs, 'ms', true)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="text-xs text-slate-500">用例升降分布</div>
              <div className="mt-2 flex items-center gap-3 text-xs font-semibold tabular-nums">
                <span className="text-emerald-600">提升 {comparison.summary.improvedCount}</span>
                <span className="text-rose-600">退化 {comparison.summary.regressedCount}</span>
                <span className="text-slate-500">持平 {comparison.summary.unchangedCount}</span>
              </div>
            </div>
          </div>

          {/* Radar + Bar Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">多维指标能力雷达图</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={comparison.metricDeltas}>
                    <PolarGrid stroke="#e2e8f0" />
                    <PolarAngleAxis dataKey="metricName" tick={{ fontSize: 11, fill: '#475569' }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Radar
                      name={`基线 ${comparison.baselineRun.targetVersion}`}
                      dataKey="baselineScore"
                      stroke="#94a3b8"
                      fill="#94a3b8"
                      fillOpacity={0.25}
                    />
                    <Radar
                      name={`候选 ${comparison.candidateRun.targetVersion}`}
                      dataKey="candidateScore"
                      stroke="#4f46e5"
                      fill="#4f46e5"
                      fillOpacity={0.35}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">分项指标得分对比</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparison.metricDeltas} margin={{ top: 8, right: 12, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="metricName" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="baselineScore"
                      name={`基线 ${comparison.baselineRun.targetVersion}`}
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="candidateScore"
                      name={`候选 ${comparison.candidateRun.targetVersion}`}
                      fill="#4f46e5"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Case-level Regression Diff Table */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                逐条用例回归差异表 ({comparison.caseDiffs.length} 条对齐用例)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">用例编号</th>
                    <th className="px-4 py-3 font-medium">输入摘要</th>
                    <th className="px-4 py-3 font-medium">变化</th>
                    <th className="px-4 py-3 font-medium">基线分 → 候选分</th>
                    <th className="px-4 py-3 font-medium">延迟变化</th>
                    <th className="px-4 py-3 font-medium">候选版本实际输出预览</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparison.caseDiffs.map((c) => (
                    <tr
                      key={c.externalId}
                      className={
                        c.status === 'REGRESSED'
                          ? 'bg-rose-50/40'
                          : c.status === 'IMPROVED'
                            ? 'bg-emerald-50/30'
                            : ''
                      }
                    >
                      <td className="px-5 py-3 font-mono font-semibold text-indigo-700">
                        {c.externalId}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-700">
                        {c.inputPreview}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            c.status === 'IMPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'REGRESSED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {c.status === 'IMPROVED'
                            ? '提升'
                            : c.status === 'REGRESSED'
                              ? '退化'
                              : '持平'}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <ScorePill score={c.baselineScore} />
                          <span className="text-slate-400">→</span>
                          <ScorePill score={c.candidateScore} />
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              c.scoreDelta > 0
                                ? 'text-emerald-600'
                                : c.scoreDelta < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-400'
                            }`}
                          >
                            ({c.scoreDelta > 0 ? '+' : ''}
                            {c.scoreDelta})
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                        {c.baselineLatencyMs} → {c.candidateLatencyMs}ms
                      </td>
                      <td className="max-w-sm truncate px-4 py-3 text-slate-600">
                        {c.candidateOutputPreview}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
