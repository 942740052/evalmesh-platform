import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Database,
  FolderGit2,
  GitCompareArrows,
  Layers,
  Play,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getProjectTypeLabel, type DashboardOverview } from '@evalmesh/shared';
import { api } from '../api/client';
import { EmptyState, LoadingSkeleton, PageHeader, ScorePill, VerdictBadge, formatTime } from '../components/ui';

export function OverviewPage({
  onNavigate,
}: {
  onNavigate: (tab: string, payload?: Record<string, string>) => void;
}) {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载总览失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading && !data) {
    return (
      <div>
        <PageHeader
          title="衡脉总览驾驶舱"
          description="实时洞察各业务项目评测健康度、发布门禁态势以及与星河数据中台的双向数据联动闭环"
        />
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error ?? '无法加载数据'}
      </div>
    );
  }

  const kpiCards = [
    {
      label: '已接入业务/AI项目',
      value: data.kpis.totalProjects,
      sub: '多态协议统一纳管',
      icon: FolderGit2,
      onClick: () => onNavigate('projects'),
    },
    {
      label: '评测集 / 黄金样本',
      value: `${data.kpis.totalDatasets} / ${data.kpis.totalCases}`,
      sub: '含数据中台血缘快照',
      icon: Database,
      onClick: () => onNavigate('datasets'),
    },
    {
      label: '累计评测 / 均分',
      value: `${data.kpis.totalRuns} 次`,
      sub: `全局综合均分 ${data.kpis.avgOverallScore.toFixed(1)}`,
      icon: Activity,
      onClick: () => onNavigate('runs'),
    },
    {
      label: '质量门禁通过率',
      value: `${data.kpis.gatePassRate.toFixed(1)}%`,
      sub: '自动把关发版质量',
      icon: CheckCircle2,
      onClick: () => onNavigate('runs'),
    },
    {
      label: '数据中台回流率',
      value: `${data.kpis.sinkDeliveryRate.toFixed(1)}%`,
      sub: `数仓宽表已入库 ${data.dataMeshSummary.warehouseRows} 条`,
      icon: Share2,
      onClick: () => onNavigate('datamesh'),
    },
  ];

  return (
    <div>
      <PageHeader
        title="衡脉总览驾驶舱"
        description="实时洞察各业务项目评测健康度、发布门禁态势以及与星河数据中台的双向数据联动闭环"
        actions={
          <>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              刷新指标
            </button>
            <button
              onClick={() => onNavigate('compare')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 transition"
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              多版本对比
            </button>
            <button
              onClick={() => onNavigate('runs', { action: 'new' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-inset ring-white/10 hover:bg-teal-800 transition"
            >
              <Play className="h-3.5 w-3.5" />
              发起评测任务
            </button>
          </>
        }
      />

      {/* KPI Strip */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              onClick={card.onClick}
              className="group rounded-2xl border border-zinc-200/80 bg-white p-4 text-left shadow-[0_1px_2px_rgba(24,24,27,0.03)] hover:border-zinc-300 hover:shadow-[0_8px_24px_-14px_rgba(24,24,27,0.12)] transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">{card.label}</span>
                <span className="rounded-lg bg-slate-100 p-2 text-slate-600 group-hover:bg-teal-50 group-hover:text-teal-700 transition">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-zinc-500">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Architectural Light Data Mesh Closed-Loop Card */}
      <div className="relative mb-6 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.03)]">
        <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-35" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 ring-1 ring-zinc-200/80">
              <Sparkles className="h-3 w-3 text-teal-700" />
              EvalMesh 通用评测与数据双向联动拓扑
            </div>
            <h2 className="mt-2 text-base font-semibold tracking-tight text-zinc-950">
              数据供给 → 统一评测执行 → 门禁裁决 → 数仓宽表回流
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:w-[62%]">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/90 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                <span className="font-mono font-semibold text-teal-700">01</span>
                上游 · 数据中台供给
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-950 tabular-nums">
                {data.dataMeshSummary.upstreamSources} 个 DWD 源表
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                自动携带血缘快照版本号
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/90 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                <span className="font-mono font-semibold text-teal-700">02</span>
                中枢 · 衡脉评测引擎
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-950 tabular-nums">
                {data.kpis.totalProjects} 项目 · {data.kpis.telemetryCount} 线上反馈
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                支持主动拨测 + Open API 接入
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/90 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                <span className="font-mono font-semibold text-teal-700">03</span>
                下游 · 数据中台回流
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-950 tabular-nums">
                {data.dataMeshSummary.deliveredEvents} 次成功入仓
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                DWS 宽表 {data.dataMeshSummary.warehouseRows} 行 · 失败 {data.dataMeshSummary.failedEvents}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Onboarding Empty State for clean production DB */}
      {data.kpis.totalProjects === 0 && data.kpis.totalRuns === 0 && (
        <div className="mb-6">
          <EmptyState
            icon={Sparkles}
            title="欢迎来到衡脉评测中台 v3.1（纯净生产模式）"
            description="当前尚未接入任何项目或评测记录。支持接入 AI / RAG / 算法 / 业务微服务 API / 数据服务等任意类型项目，并配置通用断言与门禁规则。"
            actionLabel="注册首个接入项目"
            onAction={() => onNavigate('projects', { action: 'create' })}
          />
        </div>
      )}

      {/* Main Grid: Trend Chart + Project Health */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">近期评测质量得分与通过率趋势</h3>
              <p className="text-xs text-slate-500">按时间顺序追踪各项目各版本的综合得分与用例通过率</p>
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">
              最近 {data.scoreTrend.length} 次已完成任务
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.scoreTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f766e" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0f766e" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="passGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#64748b" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#64748b" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="targetVersion"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                    boxShadow: '0 10px 25px -8px rgba(15,23,42,0.1)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="overallScore"
                  name="综合得分"
                  stroke="#0f766e"
                  strokeWidth={2}
                  fill="url(#scoreGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="passRate"
                  name="通过率 (%)"
                  stroke="#64748b"
                  strokeWidth={1.8}
                  fill="url(#passGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Project Health */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">接入项目质量健康度</h3>
            <button
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-900"
            >
              管理 <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-3">
            {data.projectHealth.map((p) => (
              <div
                key={p.projectId}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 hover:border-zinc-200 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{p.projectName}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{getProjectTypeLabel(p.projectType)}</span>
                      <span>·</span>
                      <span className="font-mono">基线 {p.baselineVersion}</span>
                    </div>
                  </div>
                  <VerdictBadge verdict={p.latestVerdict} />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-slate-500">累计评测 {p.runCount} 次</span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">最近得分</span>
                    <ScorePill score={p.latestScore} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Runs Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-zinc-700" />
            <h3 className="text-sm font-semibold text-slate-900">最新评测任务记录</h3>
          </div>
          <button
            onClick={() => onNavigate('runs')}
            className="text-xs font-medium text-zinc-700 hover:text-zinc-900"
          >
            查看全部任务 →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">任务编号</th>
                <th className="px-4 py-3 font-medium">接入项目 / 版本</th>
                <th className="px-4 py-3 font-medium">评测数据集</th>
                <th className="px-4 py-3 font-medium">综合得分</th>
                <th className="px-4 py-3 font-medium">通过率</th>
                <th className="px-4 py-3 font-medium">P95 延迟</th>
                <th className="px-4 py-3 font-medium">门禁裁决</th>
                <th className="px-4 py-3 font-medium">数据回流</th>
                <th className="px-4 py-3 font-medium">完成时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentRuns.map((run) => (
                <tr
                  key={run.id}
                  onClick={() => onNavigate('runs', { runId: run.id })}
                  className="cursor-pointer hover:bg-zinc-50/80 transition"
                >
                  <td className="px-5 py-3 font-mono font-medium text-zinc-900">{run.runNo}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{run.projectName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{run.targetVersion}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <div>{run.datasetName}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {run.lineageSnapshotId ?? run.datasetVersion}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <ScorePill score={run.overallScore} />
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    {run.passRate.toFixed(1)}% ({run.passedCases}/{run.totalCases})
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">{run.p95LatencyMs} ms</td>
                  <td className="px-4 py-3">
                    <VerdictBadge verdict={run.gateVerdict} />
                  </td>
                  <td className="px-4 py-3">
                    {run.sinkDispatched ? (
                      <span className="text-emerald-600 font-medium">已入仓</span>
                    ) : (
                      <span className="text-slate-400">未启用</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-500">
                    {formatTime(run.finishedAt ?? run.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
