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
import { PROJECT_TYPE_LABELS, type DashboardOverview } from '@evalmesh/shared';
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
      accent: 'text-indigo-600 bg-indigo-50',
      onClick: () => onNavigate('projects'),
    },
    {
      label: '评测集 / 黄金样本',
      value: `${data.kpis.totalDatasets} / ${data.kpis.totalCases}`,
      sub: '含数据中台血缘快照',
      icon: Database,
      accent: 'text-sky-600 bg-sky-50',
      onClick: () => onNavigate('datasets'),
    },
    {
      label: '累计评测 / 均分',
      value: `${data.kpis.totalRuns} 次`,
      sub: `全局综合均分 ${data.kpis.avgOverallScore.toFixed(1)}`,
      icon: Activity,
      accent: 'text-violet-600 bg-violet-50',
      onClick: () => onNavigate('runs'),
    },
    {
      label: '质量门禁通过率',
      value: `${data.kpis.gatePassRate.toFixed(1)}%`,
      sub: '自动把关发版质量',
      icon: CheckCircle2,
      accent: 'text-emerald-600 bg-emerald-50',
      onClick: () => onNavigate('runs'),
    },
    {
      label: '数据中台回流率',
      value: `${data.kpis.sinkDeliveryRate.toFixed(1)}%`,
      sub: `数仓宽表已入库 ${data.dataMeshSummary.warehouseRows} 条`,
      icon: Share2,
      accent: 'text-amber-600 bg-amber-50',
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              多版本对比
            </button>
            <button
              onClick={() => onNavigate('runs', { action: 'new' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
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
              className="group rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs hover:border-indigo-300 hover:shadow-md transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <span className={`rounded-lg p-2 ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Data Mesh Live Closed-Loop Banner */}
      <div className="mb-6 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-5 text-white shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-xs font-medium text-indigo-200 ring-1 ring-indigo-400/30">
              <Sparkles className="h-3 w-3" />
              EvalMesh 数据中台与多项目双向联动拓扑
            </div>
            <h2 className="mt-2 text-base font-semibold">
              数据供给 → 统一评测执行 → 门禁裁决 → 数仓宽表回流
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:w-[62%]">
            <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs ring-1 ring-white/15">
              <div className="text-[11px] text-indigo-200">上游 · 数据中台供给</div>
              <div className="mt-1 text-lg font-bold tabular-nums">
                {data.dataMeshSummary.upstreamSources} 个 DWD 源表
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300">
                自动携带血缘快照版本号
              </div>
            </div>
            <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs ring-1 ring-white/15">
              <div className="text-[11px] text-sky-200">中枢 · 衡脉评测引擎</div>
              <div className="mt-1 text-lg font-bold tabular-nums">
                {data.kpis.totalProjects} 项目 · {data.kpis.telemetryCount} 线上反馈
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300">
                支持主动拨测 + Open API 接入
              </div>
            </div>
            <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs ring-1 ring-white/15">
              <div className="text-[11px] text-emerald-200">下游 · 数据中台回流</div>
              <div className="mt-1 text-lg font-bold tabular-nums">
                {data.dataMeshSummary.deliveredEvents} 次成功入仓
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300">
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
            title="欢迎来到衡脉评测中台 v3.0（纯净生产模式）"
            description="当前尚未接入任何业务项目或评测记录。请先注册第一个接入项目（支持 KBA SSE、EDP 指标 API、OpenAI 兼容接口或 HTTP JSON），并创建评测数据集即可启动自动化质量门禁。"
            actionLabel="注册首个接入项目"
            onAction={() => onNavigate('projects')}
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
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="passGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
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
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                    boxShadow: '0 10px 25px -5px rgba(15,23,42,0.1)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="overallScore"
                  name="综合得分"
                  stroke="#4f46e5"
                  strokeWidth={2.2}
                  fill="url(#scoreGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="passRate"
                  name="通过率 (%)"
                  stroke="#10b981"
                  strokeWidth={2}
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
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              管理 <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-3">
            {data.projectHealth.map((p) => (
              <div
                key={p.projectId}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 hover:border-indigo-200 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{p.projectName}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{PROJECT_TYPE_LABELS[p.projectType]}</span>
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
            <Layers className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">最新评测任务记录</h3>
          </div>
          <button
            onClick={() => onNavigate('runs')}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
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
                  className="cursor-pointer hover:bg-indigo-50/40 transition"
                >
                  <td className="px-5 py-3 font-mono font-medium text-indigo-700">{run.runNo}</td>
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
