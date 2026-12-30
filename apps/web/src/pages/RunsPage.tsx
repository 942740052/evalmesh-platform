import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Play,
  PlayCircle,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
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
import {
  ADAPTER_TYPE_LABELS,
  getProjectTypeLabel,
  type Dataset,
  type EvalRun,
  type EvalRunDetail,
  type MetricDefinition,
  type Project,
  type QualityGate,
  type UserAccount,
} from '@evalmesh/shared';
import { api } from '../api/client';
import { canDeleteRuns, canExecuteRuns } from '../utils/rbac';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  RunStatusBadge,
  ScorePill,
  VerdictBadge,
  formatTime,
} from '../components/ui';

export function RunsPage({
  initialRunId,
  initialDatasetId,
  openNewOnMount,
  currentUser,
  onNavigate,
  onToast,
}: {
  initialRunId?: string;
  initialDatasetId?: string;
  openNewOnMount?: boolean;
  currentUser?: UserAccount | null;
  onNavigate?: (tab: string, payload?: Record<string, string>) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canExecute = canExecuteRuns(currentUser);
  const canDelete = canDeleteRuns(currentUser);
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
  const [deleteTarget, setDeleteTarget] = useState<EvalRun | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [runForm, setRunForm] = useState({
    projectId: '',
    targetVersion: 'v2.4.0-rc1',
    datasetId: '',
    gateId: '',
    metricCodes: ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
    dispatchToSinks: true,
    concurrency: 4,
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
        datasetId: initialDatasetId || prev.datasetId || d[0]?.id || '',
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
    setSubmitting(true);
    try {
      const created = await api.createRun({
        ...runForm,
        triggerSource: 'console',
        waitForCompletion: false,
      });
      onToast(`评测任务 ${created.runNo} 已异步提交，正在并发执行中...`);
      setNewOpen(false);
      await loadRuns();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '启动评测失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRun = async (run: EvalRun) => {
    try {
      await api.cancelRun(run.id);
      onToast(`已发送取消指令：${run.runNo}`);
      await loadRuns();
      if (selectedRun?.id === run.id) await openRunDetail(run.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '取消任务失败', 'error');
    }
  };

  const handleRerun = async (run: EvalRun) => {
    try {
      const created = await api.rerunRun(run.id, {
        waitForCompletion: false,
        concurrency: runForm.concurrency,
      });
      onToast(`已基于 ${run.runNo} 发起重跑任务 ${created.runNo}`);
      await loadRuns();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重跑任务失败', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteRun(deleteTarget.id);
      onToast(`已删除评测任务 ${deleteTarget.runNo}`);
      if (selectedRun?.id === deleteTarget.id) setSelectedRun(null);
      setDeleteTarget(null);
      await loadRuns();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除任务失败', 'error');
    } finally {
      setDeleting(false);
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
              disabled={!canExecute}
              title={canExecute ? '发起新评测任务' : '仅管理员 / 算法 / QA 可发起评测任务'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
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
      {loading && runs.length === 0 ? (
        <LoadingSkeleton variant="table" count={5} />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={PlayCircle}
          title="暂无评测执行记录"
          description="选择任意接入项目、版本与数据集，即可发起非阻塞异步评测任务并实时查看并发进度条与门禁裁决。"
          actionLabel="发起首个评测任务"
          onAction={() => setNewOpen(true)}
        />
      ) : (
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-slate-500">
              <tr>
                <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">任务编号</th>
                <th className="px-3 py-2.5 font-medium">项目 / 版本 · 数据集</th>
                <th className="px-3 py-2.5 font-medium whitespace-nowrap">进度与条数</th>
                <th className="px-3 py-2.5 font-medium whitespace-nowrap">得分 / 通过率</th>
                <th className="px-2.5 py-2.5 font-medium whitespace-nowrap">Avg / P95</th>
                <th className="px-2.5 py-2.5 font-medium whitespace-nowrap">门禁</th>
                <th className="px-3.5 py-2.5 font-medium whitespace-nowrap text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map((run) => {
                const isActive = run.status === 'RUNNING' || run.status === 'QUEUED';
                const pct =
                  run.totalCases > 0
                    ? Math.min(100, Math.round((run.completedCases / run.totalCases) * 100))
                    : 0;
                return (
                <tr
                  key={run.id}
                  onClick={() => openRunDetail(run.id)}
                  className="cursor-pointer hover:bg-teal-50/30 transition"
                >
                  <td className="px-3.5 py-3 whitespace-nowrap">
                    <div className="font-mono text-[11px] font-semibold text-teal-800">
                      {run.runNo}
                    </div>
                    <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0 font-mono text-[10px] text-slate-500">
                      {run.triggerSource}
                    </span>
                  </td>
                  <td className="px-3 py-3 max-w-[240px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate font-medium text-slate-900" title={run.projectName}>
                        {run.projectName}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0 font-mono text-[10px] text-slate-600">
                        {run.targetVersion}
                      </span>
                    </div>
                    <div
                      className="mt-0.5 truncate text-[11px] text-slate-500"
                      title={`${run.datasetName} (${run.lineageSnapshotId ?? run.datasetVersion})`}
                    >
                      {run.datasetName}
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <RunStatusBadge status={run.status} />
                      <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {run.completedCases}/{run.totalCases} 条
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isActive
                            ? 'bg-teal-600 animate-pulse'
                            : run.status === 'FAILED'
                              ? 'bg-rose-500'
                              : 'bg-teal-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <ScorePill score={run.overallScore} />
                      <span className="tabular-nums text-slate-700 font-medium">
                        {run.passRate.toFixed(0)}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                      通过 {run.passedCases}/{run.totalCases} 条
                    </div>
                  </td>
                  <td className="px-2.5 py-3 tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                    <div>{run.avgLatencyMs}ms</div>
                    <div className="text-[10px] text-slate-400">P95 {run.p95LatencyMs}ms</div>
                  </td>
                  <td className="px-2.5 py-3 whitespace-nowrap">
                    <VerdictBadge verdict={run.gateVerdict} />
                  </td>
                  <td
                    className="px-3.5 py-3 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => openRunDetail(run.id)}
                        className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-teal-200/90 bg-teal-50/70 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100/80 transition"
                      >
                        <Eye className="h-3 w-3" />
                        报告
                      </button>
                      {isActive ? (
                        <button
                          onClick={() => handleCancelRun(run)}
                          disabled={!canExecute}
                          className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                          title={canExecute ? '取消运行中任务' : '无执行权限'}
                        >
                          <Square className="h-3 w-3" />
                          取消
                        </button>
                      ) : (
                        <button
                          onClick={() => handleRerun(run)}
                          disabled={!canExecute}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                          title={canExecute ? '一键重跑该配置' : '仅管理员 / 算法 / QA 可重跑'}
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setDeleteTarget(run)}
                        disabled={!canDelete}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                        title={canDelete ? '删除任务记录' : '仅管理员 / QA 可删除评测记录'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* New Run Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="发起新评测任务"
        subtitle="编排目标项目、待测版本、数据集与评测算子，支持有界并发异步执行与门禁裁决"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleStartRun} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-medium text-slate-700">被测接入项目 *</label>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewOpen(false);
                      onNavigate('projects', { action: 'create' });
                    }}
                    className="text-[11px] font-medium text-zinc-700 hover:text-zinc-900 hover:underline"
                  >
                    + 注册新项目
                  </button>
                )}
              </div>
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
                  const smartMetrics =
                    proj?.adapterType === 'kba-sse'
                      ? ['refusal_citation_guard', 'llm_stream_sla']
                      : proj?.adapterType === 'edp-metrics-api' || proj?.type === 'data-service'
                        ? ['json_schema', 'numeric_tolerance', 'latency_sla']
                        : proj?.type === 'business-api'
                          ? ['field_assertions', 'json_schema', 'latency_sla']
                          : proj?.type === 'algorithm'
                            ? ['exact_match', 'numeric_tolerance', 'latency_sla']
                            : ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'];
                  const availableCodes = new Set(metrics.map((m) => m.code));
                  const filteredSmart = smartMetrics.filter((c) => availableCodes.has(c));
                  setRunForm((prev) => ({
                    ...prev,
                    projectId: pid,
                    targetVersion: proj?.baselineVersion || prev.targetVersion,
                    datasetId: matchedDs?.id ?? prev.datasetId,
                    metricCodes: filteredSmart.length > 0 ? filteredSmart : prev.metricCodes,
                  }));
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · [{getProjectTypeLabel(p.type)}]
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
                placeholder="如 v1.2.0 / main / release-202612"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              {(() => {
                const selectedProj = projects.find((x) => x.id === runForm.projectId);
                if (!selectedProj) return null;
                if (selectedProj.adapterType === 'builtin-simulator') {
                  return (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-400">仿真预设：</span>
                      {['v2.4.0-rc1', 'v2.2.0', 'v2.0.0-bad'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRunForm({ ...runForm, targetVersion: preset })}
                          className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  );
                }
                return (
                  <div className="mt-1.5 truncate text-[10px] text-slate-500">
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700 mr-1.5">
                      {ADAPTER_TYPE_LABELS[selectedProj.adapterType]}
                    </span>
                    <span className="font-mono">{selectedProj.endpointUrl}</span>
                  </div>
                );
              })()}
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
                        ? 'border-teal-600/60 bg-zinc-100/80 text-zinc-950'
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

          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-slate-700 ring-1 ring-slate-200/70">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={runForm.dispatchToSinks}
                onChange={(e) => setRunForm({ ...runForm, dispatchToSinks: e.target.checked })}
                className="rounded border-slate-300 text-zinc-700"
              />
              <span>完成后自动组装宽表事件回流至星河数据中台 Sink</span>
            </label>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="text-[11px] text-slate-500">并发数</span>
              <select
                value={runForm.concurrency}
                onChange={(e) => setRunForm({ ...runForm, concurrency: Number(e.target.value) })}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
              >
                {[1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}x
                  </option>
                ))}
              </select>
            </div>
          </div>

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
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {submitting ? '正在提交...' : '异步发起评测'}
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
            <div className="flex flex-wrap items-center justify-end gap-2">
              {(selectedRun.status === 'RUNNING' || selectedRun.status === 'QUEUED') && (
                <button
                  onClick={() => handleCancelRun(selectedRun)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Square className="h-3.5 w-3.5" />
                  取消当前任务
                </button>
              )}
              <button
                onClick={() => handleRerun(selectedRun)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5" />
                重跑此配置
              </button>
              <button
                onClick={() => handleExportMarkdown(selectedRun)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-200/80"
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
                <div className="mt-1 text-xl font-bold text-zinc-900 tabular-nums">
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
                      <Bar dataKey="avgScore" name="平均分" fill="#0d9488" radius={[6, 6, 0, 0]} />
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
                        <span className="font-mono font-semibold text-zinc-900">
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
                      <div className="rounded-lg bg-zinc-50/80 p-2.5">
                        <div className="mb-1 text-[10px] font-semibold text-zinc-700">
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除评测记录「${deleteTarget?.runNo ?? ''}」`}
        description="将同时清理该任务关联的逐条用例结果与回流投递日志，确认删除？"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
