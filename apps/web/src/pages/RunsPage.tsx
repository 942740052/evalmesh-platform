import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Dataset,
  EvalRun,
  EvalRunDetail,
  MetricDefinition,
  Project,
  QualityGate,
} from '@evalmesh/shared';
import { api } from '../api/client';
import {
  Modal,
  PageHeader,
  RunStatusBadge,
  ScorePill,
  VerdictBadge,
  formatTime,
} from '../components/ui';

export function RunsPage({
  initialRunId,
  openNewOnMount,
  onToast,
}: {
  initialRunId?: string;
  openNewOnMount?: boolean;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [metrics, setMetrics] = useState<MetricDefinition[]>([]);
  const [gates, setGates] = useState<QualityGate[]>([]);

  const [projectFilter, setProjectFilter] = useState('all');
  const [verdictFilter, setVerdictFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [newOpen, setNewOpen] = useState(Boolean(openNewOnMount));
  const [selectedRun, setSelectedRun] = useState<EvalRunDetail | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);

  const [runForm, setRunForm] = useState({
    projectId: '',
    targetVersion: 'v2.4.0-rc1',
    datasetId: '',
    gateId: '',
    metricCodes: ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
    dispatchToSinks: true,
  });

  const loadRuns = async () => {
    setLoading(true);
    try {
      const list = await api.listRuns({ projectId: projectFilter, verdict: verdictFilter });
      setRuns(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载评测任务失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadMetadata = async () => {
    try {
      const [p, d, m, g] = await Promise.all([
        api.listProjects(),
        api.listDatasets(),
        api.listMetrics(),
        api.listGates(),
      ]);
      setProjects(p);
      setDatasets(d);
      setMetrics(m);
      setGates(g);
      setRunForm((prev) => ({
        ...prev,
        projectId: prev.projectId || p[0]?.id || '',
        datasetId: prev.datasetId || d[0]?.id || '',
        gateId: prev.gateId || g.find((x) => x.isDefault)?.id || g[0]?.id || '',
      }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载基础配置失败', 'error');
    }
  };

  const openRunDetail = async (id: string) => {
    try {
      setSelectedRun(await api.getRun(id));
      setFailedOnly(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载任务明细失败', 'error');
    }
  };

  useEffect(() => {
    void loadMetadata();
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [projectFilter, verdictFilter]);

  useEffect(() => {
    if (initialRunId) {
      void openRunDetail(initialRunId);
    }
  }, [initialRunId]);

  // Auto-poll if any run is still RUNNING or QUEUED
  useEffect(() => {
    const hasActive = runs.some((r) => r.status === 'RUNNING' || r.status === 'QUEUED');
    if (!hasActive) return;
    const timer = setInterval(() => {
      void loadRuns();
      if (selectedRun && (selectedRun.status === 'RUNNING' || selectedRun.status === 'QUEUED')) {
        void openRunDetail(selectedRun.id);
      }
    }, 800);
    return () => clearInterval(timer);
  }, [runs, selectedRun]);

  const toggleMetric = (code: string) => {
    setRunForm((prev) => {
      const exists = prev.metricCodes.includes(code);
      if (exists && prev.metricCodes.length === 1) return prev;
      return {
        ...prev,
        metricCodes: exists
          ? prev.metricCodes.filter((c) => c !== code)
          : [...prev.metricCodes, code],
      };
    });
  };

  const handleStartRun = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createRun({
        ...runForm,
        triggerSource: 'console',
        waitForCompletion: true,
      });
      onToast(
        `评测任务 ${created.runNo} 已完成：综合得分 ${created.overallScore.toFixed(1)}，门禁 ${created.gateVerdict}，并已触发数据中台回流`,
      );
      setNewOpen(false);
      await loadRuns();
      await openRunDetail(created.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '启动评测失败', 'error');
    }
  };

  const handleExportMarkdown = async (run: EvalRunDetail) => {
    try {
      const res = await api.exportRunReportJson(run.id);
      const blob = new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`已导出 Markdown 报告：${res.filename}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出报告失败', 'error');
    }
  };

  const filteredResults =
    selectedRun?.results.filter((r) => (!failedOnly ? true : !r.passed)) ?? [];

  return (
    <div>
      <PageHeader
        title="评测执行中心"
        description="编排目标项目、待测版本、数据集、指标算子与门禁规则，异步执行全量样本并自动回流数据中台"
        actions={
          <>
            <button
              onClick={loadRuns}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              刷新列表
            </button>
            <button
              onClick={() => setNewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Play className="h-3.5 w-3.5" />
              发起新评测任务
            </button>
          </>
        }
      />

      {/* Filter Bar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
        >
          <option value="all">全部接入项目</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          value={verdictFilter}
          onChange={(e) => setVerdictFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
        >
          <option value="all">全部门禁状态</option>
          <option value="PASS">PASS 通过</option>
          <option value="WARN">WARN 预警</option>
          <option value="BLOCK">BLOCK 阻断</option>
        </select>
      </div>

      {/* Runs Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">任务编号</th>
                <th className="px-4 py-3 font-medium">项目 / 版本</th>
                <th className="px-4 py-3 font-medium">评测数据集 & 血缘</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">综合得分</th>
                <th className="px-4 py-3 font-medium">通过率</th>
                <th className="px-4 py-3 font-medium">Avg / P95 延迟</th>
                <th className="px-4 py-3 font-medium">门禁裁决</th>
                <th className="px-4 py-3 font-medium">触发来源</th>
                <th className="px-4 py-3 font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-5 py-3 font-mono font-semibold text-indigo-700">{run.runNo}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{run.projectName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{run.targetVersion}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-700">{run.datasetName}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {run.lineageSnapshotId ?? run.datasetVersion}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RunStatusBadge status={run.status} />
                    <div className="mt-1 text-[10px] text-slate-400 tabular-nums">
                      {run.completedCases}/{run.totalCases} 条
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <ScorePill score={run.overallScore} />
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    {run.passRate.toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {run.avgLatencyMs} / {run.p95LatencyMs} ms
                  </td>
                  <td className="px-4 py-3">
                    <VerdictBadge verdict={run.gateVerdict} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                      {run.triggerSource}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => openRunDetail(run.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      查看报告
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Run Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="发起新评测任务"
        subtitle="提示：版本号包含 2.3/2.4/rc/pro 将模拟优化版本，包含 bad/fail 将模拟退化版本以验证门禁阻断"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleStartRun} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">被测接入项目 *</label>
              <select
                required
                value={runForm.projectId}
                onChange={(e) => {
                  const pid = e.target.value;
                  const proj = projects.find((x) => x.id === pid);
                  const matchedDs =
                    proj?.code === 'proj_kba_agent'
                      ? datasets.find((d) => d.code.includes('kba'))
                      : proj?.code === 'proj_edp_metrics'
                        ? datasets.find((d) => d.code.includes('edp'))
                        : proj?.code === 'proj_risk_scorer'
                          ? datasets.find((d) => d.code.includes('risk'))
                          : proj?.code === 'proj_mkt_llm'
                            ? datasets.find((d) => d.code.includes('mkt'))
                            : datasets.find((d) => d.code.includes('cs'));
                  setRunForm((prev) => ({
                    ...prev,
                    projectId: pid,
                    datasetId: matchedDs?.id ?? prev.datasetId,
                    metricCodes:
                      proj?.code === 'proj_kba_agent'
                        ? ['refusal_citation_guard', 'semantic_similarity', 'llm_judge_rubric', 'latency_sla']
                        : proj?.code === 'proj_edp_metrics'
                          ? ['json_schema', 'latency_sla']
                          : proj?.code === 'proj_risk_scorer'
                            ? ['exact_match', 'json_schema', 'latency_sla']
                            : ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
                  }));
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">待测版本号 *</label>
              <input
                required
                value={runForm.targetVersion}
                onChange={(e) => setRunForm({ ...runForm, targetVersion: e.target.value })}
                placeholder="如 v2.4.0-rc1 或 v2.0.0-bad"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {['v2.4.0-rc1', 'v2.2.0', 'v2.0.0-bad'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRunForm({ ...runForm, targetVersion: preset })}
                    className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">评测数据集 *</label>
              <select
                required
                value={runForm.datasetId}
                onChange={(e) => setRunForm({ ...runForm, datasetId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.version} · {d.caseCount}条)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">质量门禁模板</label>
              <select
                value={runForm.gateId}
                onChange={(e) => setRunForm({ ...runForm, gateId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {gates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (得分≥{g.minOverallScore}, 通过率≥{g.minPassRate}%)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-slate-700">选择评测指标算子（可多选）</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {metrics.map((m) => {
                const checked = runForm.metricCodes.includes(m.code);
                return (
                  <button
                    type="button"
                    key={m.code}
                    onClick={() => toggleMetric(m.code)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50/70 text-indigo-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">{m.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] opacity-70">
                      权重 {m.defaultWeight}x · 线 {m.passThreshold}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-slate-700 ring-1 ring-slate-200/70">
            <input
              type="checkbox"
              checked={runForm.dispatchToSinks}
              onChange={(e) => setRunForm({ ...runForm, dispatchToSinks: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>评测完成后自动组装宽表事件回流至上游/下游已启用的星河数据中台 Sink</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Play className="h-3.5 w-3.5" />
              立即执行评测
            </button>
          </div>
        </form>
      </Modal>

      {/* Run Report Detail Modal */}
      <Modal
        open={Boolean(selectedRun)}
        onClose={() => setSelectedRun(null)}
        title={`评测质量报告 · ${selectedRun?.runNo ?? ''}`}
        subtitle={
          selectedRun
            ? `${selectedRun.projectName} (${selectedRun.targetVersion}) · 数据集 ${selectedRun.datasetName} · 血缘快照 ${selectedRun.lineageSnapshotId ?? 'local'}`
            : ''
        }
        maxWidth="max-w-5xl"
      >
        {selectedRun && (
          <div className="space-y-5 text-xs">
            <div className="flex justify-end">
              <button
                onClick={() => handleExportMarkdown(selectedRun)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Download className="h-3.5 w-3.5" />
                导出 Markdown 质量报告
              </button>
            </div>
            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <div className="text-[11px] text-slate-500">门禁裁决</div>
                <div className="mt-1.5">
                  <VerdictBadge verdict={selectedRun.gateVerdict} />
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <div className="text-[11px] text-slate-500">加权综合得分</div>
                <div className="mt-1 text-xl font-bold text-indigo-700 tabular-nums">
                  {selectedRun.overallScore.toFixed(1)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <div className="text-[11px] text-slate-500">样本通过率</div>
                <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                  {selectedRun.passRate.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <div className="text-[11px] text-slate-500">P50 / P95 延迟</div>
                <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                  {selectedRun.p50LatencyMs} / {selectedRun.p95LatencyMs} ms
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <div className="text-[11px] text-slate-500">数据中台回流</div>
                <div className="mt-1.5 font-semibold text-emerald-700">
                  {selectedRun.sinkDispatched ? '已投递入仓' : '未启用'}
                </div>
              </div>
            </div>

            {/* Gate Checks + Metric Breakdown Chart */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="mb-3 font-semibold text-slate-900">
                  质量门禁核验明细（{selectedRun.gateName}）
                </h4>
                <div className="space-y-2">
                  {selectedRun.gateChecks.map((chk) => (
                    <div
                      key={chk.rule}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        {chk.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500" />
                        )}
                        <span className="font-medium text-slate-700">{chk.rule}</span>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          chk.passed ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        实测 {chk.actual}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="mb-2 font-semibold text-slate-900">各指标算子平均得分</h4>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={selectedRun.metricSummary}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="metricName" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="avgScore" name="平均分" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Case-level results */}
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="font-semibold text-slate-900">
                  逐条用例评测明细 ({filteredResults.length}/{selectedRun.results.length})
                </h4>
                <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={failedOnly}
                    onChange={(e) => setFailedOnly(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  仅看未通过用例 (Bad Cases)
                </label>
              </div>
              <div className="space-y-3">
                {filteredResults.map((res) => (
                  <div
                    key={res.id}
                    className={`rounded-xl border p-3.5 ${
                      res.passed
                        ? 'border-slate-200 bg-white'
                        : 'border-rose-200 bg-rose-50/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-indigo-700">
                          {res.externalId}
                        </span>
                        <ScorePill score={res.caseScore} />
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            res.passed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {res.passed ? '通过' : '未通过'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {res.latencyMs} ms
                        </span>
                        {res.tokenUsage > 0 && <span>Tokens: {res.tokenUsage}</span>}
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <div className="mb-1 text-[10px] font-semibold text-slate-400">输入 Input</div>
                        <div className="text-slate-700 break-words">
                          {typeof res.input.query === 'string'
                            ? res.input.query
                            : JSON.stringify(res.input)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-50/40 p-2.5">
                        <div className="mb-1 text-[10px] font-semibold text-emerald-600">
                          期望 Expected
                        </div>
                        <div className="text-slate-700 break-words">
                          {typeof res.expected.answer === 'string'
                            ? res.expected.answer
                            : JSON.stringify(res.expected)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-indigo-50/40 p-2.5">
                        <div className="mb-1 text-[10px] font-semibold text-indigo-600">
                          被测实际输出 Actual
                        </div>
                        <div className="text-slate-800 break-words">
                          {typeof res.actualOutput.answer === 'string'
                            ? res.actualOutput.answer
                            : JSON.stringify(res.actualOutput)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {res.metricScores.map((ms) => (
                        <div
                          key={ms.metricCode}
                          title={ms.reason}
                          className={`rounded-md px-2 py-1 text-[11px] ring-1 ${
                            ms.passed
                              ? 'bg-emerald-50/70 text-emerald-800 ring-emerald-200'
                              : 'bg-rose-50 text-rose-800 ring-rose-200'
                          }`}
                        >
                          <span className="font-medium">{ms.metricName}:</span>{' '}
                          <span className="font-mono font-bold">{ms.score}</span>
                          <span className="ml-1.5 opacity-75">({ms.reason})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="text-right text-[11px] text-slate-400">
              创建时间：{formatTime(selectedRun.createdAt)} · 完成时间：{formatTime(selectedRun.finishedAt)}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
