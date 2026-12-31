import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Code2,
  Database,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DataSink,
  DataSinkEvent,
  DataSource,
  Dataset,
  MockDataPlatformRecord,
  Project,
  TelemetryTrace,
  UserAccount,
} from '@evalmesh/shared';
import { api } from '../api/client';
import { canManageDataMesh } from '../utils/rbac';
import {
  ConfirmDialog,
  Modal,
  PageHeader,
  ScorePill,
  SinkStatusBadge,
  VerdictBadge,
  formatTime,
} from '../components/ui';

export function DataMeshPage({
  currentUser,
  onToast,
}: {
  currentUser?: UserAccount | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canManageMesh = canManageDataMesh(currentUser);
  const [subTab, setSubTab] = useState<'channels' | 'outbox' | 'warehouse' | 'telemetry'>(
    'channels',
  );
  const [sources, setSources] = useState<DataSource[]>([]);
  const [sinks, setSinks] = useState<DataSink[]>([]);
  const [events, setEvents] = useState<DataSinkEvent[]>([]);
  const [warehouse, setWarehouse] = useState<MockDataPlatformRecord[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryTrace[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  const [inspectPayload, setInspectPayload] = useState<unknown | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<TelemetryTrace | null>(null);
  const [promoteForm, setPromoteForm] = useState({
    datasetId: '',
    expectedAnswer: '',
    keywords: '',
  });
  const [sourceModal, setSourceModal] = useState(false);
  const [sinkModal, setSinkModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'source' | 'sink';
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [srcForm, setSrcForm] = useState({
    code: '',
    name: '',
    platformName: '星河数据中台',
    connectorType: 'mock-dataplatform' as 'mock-dataplatform' | 'http-pull' | 'edp-api-pull',
    endpointUrl: 'mock://star-dp/api/v1/samples',
    sourceTable: 'dwd_custom_eval_samples_di',
    domain: '通用业务',
    description: '',
  });

  const [snkForm, setSnkForm] = useState({
    code: '',
    name: '',
    platformName: '星河数据中台',
    sinkType: 'mock-dataplatform' as 'mock-dataplatform' | 'http-webhook' | 'riskshield-feedback',
    endpointUrl: 'mock://star-dp/api/v1/warehouse/ingest',
    targetTable: 'dws_evalmesh_run_metrics_di',
    enabled: true,
  });

  const loadAll = async () => {
    try {
      const [src, snk, ev, wh, tel, ds, prj] = await Promise.all([
        api.listSources(),
        api.listSinks(),
        api.listSinkEvents(),
        api.listWarehouseRecords(),
        api.listTelemetry(),
        api.listDatasets(),
        api.listProjects(),
      ]);
      setSources(src);
      setSinks(snk);
      setEvents(ev);
      setWarehouse(wh);
      setTelemetry(tel);
      setDatasets(ds);
      setProjects(prj);
      if (!promoteForm.datasetId && ds[0]) {
        setPromoteForm((p) => ({ ...p, datasetId: ds[0].id }));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载数据中台互联信息失败', 'error');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleToggleSink = async (sink: DataSink) => {
    try {
      const res = await api.toggleSink(sink.id);
      onToast(`回流通道「${sink.name}」已${res.enabled ? '启用' : '停用'}`);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '切换失败', 'error');
    }
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSource(srcForm);
      onToast(`上游数据源「${srcForm.name}」注册成功`);
      setSourceModal(false);
      setSrcForm((p) => ({ ...p, code: '', name: '', description: '' }));
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建数据源失败', 'error');
    }
  };

  const handleCreateSink = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSink(snkForm);
      onToast(`下游回流通道「${snkForm.name}」创建成功`);
      setSinkModal(false);
      setSnkForm((p) => ({ ...p, code: '', name: '' }));
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建回流通道失败', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'source') {
        await api.deleteSource(deleteTarget.id);
        onToast(`已删除上游数据源「${deleteTarget.name}」`);
      } else {
        await api.deleteSink(deleteTarget.id);
        onToast(`已删除下游回流通道「${deleteTarget.name}」`);
      }
      setDeleteTarget(null);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleRetryEvent = async (eventId: string) => {
    try {
      const updated = await api.retrySinkEvent(eventId);
      onToast(
        updated.status === 'DELIVERED' ? '重试投递成功，已入仓' : `重试失败：${updated.responseText}`,
        updated.status === 'DELIVERED' ? 'success' : 'error',
      );
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重试失败', 'error');
    }
  };

  const handleSimulateExternalReport = async () => {
    const csProject = projects.find((p) => p.code === 'proj_cs_rag') ?? projects[0];
    if (!csProject) return;
    try {
      await api.reportTelemetryViaOpenApi(csProject.apiKey, {
        traceId: `tr_live_${Date.now().toString().slice(-6)}`,
        version: csProject.baselineVersion,
        input: { query: '使用礼品卡支付的订单发生退货，资金退回原银行卡还是礼品卡？' },
        output: { answer: '一般会在 3-5 天内退回到您原来的支付账户。' },
        latencyMs: 1140,
        userFeedback: 'thumbs_down',
        metadata: { channel: 'open-api-live-demo', note: '未明确说明礼品卡余额退回原卡且不可提现' },
      });
      onToast(`已通过 Open API (X-EvalMesh-Key) 模拟业务项目「${csProject.name}」上报 1 条线上异常样本`);
      setSubTab('telemetry');
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '模拟上报失败', 'error');
    }
  };

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteTarget) return;
    try {
      const keywords = promoteForm.keywords
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.promoteTelemetry(promoteTarget.id, {
        datasetId: promoteForm.datasetId,
        expected: {
          answer: promoteForm.expectedAnswer.trim(),
          ...(keywords.length > 0 ? { keywords } : {}),
        },
        difficulty: 'hard',
        tags: ['线上反馈回流'],
      });
      onToast(`线上异常样本已沉淀为回归用例 ${res.externalId}`);
      setPromoteTarget(null);
      setPromoteForm((p) => ({ ...p, expectedAnswer: '', keywords: '' }));
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '沉淀失败', 'error');
    }
  };

  const tabs = [
    { id: 'channels', label: `上下游通道 (${sources.length + sinks.length})` },
    { id: 'outbox', label: `回流投递审计 Outbox (${events.length})` },
    { id: 'warehouse', label: `星河数据中台 DWS 宽表 (${warehouse.length})` },
    { id: 'telemetry', label: `外部项目线上反馈 (${telemetry.length})` },
  ] as const;

  return (
    <div>
      <PageHeader
        title="三大中台互联与开放生态中心"
        description="打通「数据中台 (EDP)」样本拉取与宽表回流、「安全风控中台 (RiskShield)」红队样本接收与安全门禁反向收紧，以及业务项目线上异常沉淀"
        actions={
          <>
            <button
              onClick={handleSimulateExternalReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-200/80"
            >
              <Send className="h-3.5 w-3.5" />
              模拟外部项目 Open API 上报
            </button>
            <button
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新状态
            </button>
          </>
        }
      />

      {/* Sub-navigation */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === t.id
                ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-300/80 shadow-xs'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Upstream & Downstream Channels */}
      {subTab === 'channels' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowDownToLine className="h-4 w-4 text-sky-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  上游 · 数据中台样本数据源 ({sources.length})
                </h3>
              </div>
              <button
                onClick={() => setSourceModal(true)}
                disabled={!canManageMesh}
                title={canManageMesh ? '注册上游数据源' : '仅管理员或数据中台工程师可配置数据源'}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" /> 注册数据源
              </button>
            </div>
            <div className="space-y-3">
              {sources.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{s.name}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                        {s.platformName}
                      </span>
                      <button
                        onClick={() => setDeleteTarget({ type: 'source', id: s.id, name: s.name })}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除数据源"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-zinc-900">
                    源表：{s.sourceTable}
                  </div>
                  <p className="mt-1 text-slate-500">{s.description}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                    <span>业务域：{s.domain}</span>
                    <span>最近同步：{formatTime(s.lastSyncedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowUpFromLine className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  下游 · 数据中台与 Webhook 回流通道 ({sinks.length})
                </h3>
              </div>
              <button
                onClick={() => setSinkModal(true)}
                disabled={!canManageMesh}
                title={canManageMesh ? '新增下游回流通道' : '仅管理员或数据中台工程师可配置回流通道'}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" /> 新增回流通道
              </button>
            </div>
            <div className="space-y-3">
              {sinks.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{s.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-emerald-700">
                        目标宽表：{s.targetTable}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        onClick={() => handleToggleSink(s)}
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                          s.enabled
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {s.enabled ? '已启用' : '已停用'}
                      </button>
                      <button
                        onClick={() => setDeleteTarget({ type: 'sink', id: s.id, name: s.name })}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除回流通道"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 truncate font-mono text-[11px] text-slate-500">
                    {s.platformName} · {s.endpointUrl}
                  </div>
                </div>
              ))}

              <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/80 p-3.5 text-xs">
                <div className="font-semibold text-zinc-950">
                  离线数仓批量拉取接口 (DolphinScheduler / DataX)
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-900 break-all">
                  GET /api/v1/open/metrics/export?since=2026-12-01T00:00:00Z
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Outbox Delivery Audit */}
      {subTab === 'outbox' && (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">事件类型 / 任务号</th>
                  <th className="px-4 py-3 font-medium">目标通道 & 宽表</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                  <th className="px-4 py-3 font-medium">HTTP / 回执</th>
                  <th className="px-4 py-3 font-medium">重试次数</th>
                  <th className="px-4 py-3 font-medium">投递时间</th>
                  <th className="px-4 py-3 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-mono font-semibold text-zinc-900">{ev.eventType}</div>
                      <div className="font-mono text-[11px] text-slate-500">{ev.runNo}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{ev.sinkName}</div>
                      <div className="font-mono text-[11px] text-slate-400">{ev.targetTable}</div>
                    </td>
                    <td className="px-4 py-3">
                      <SinkStatusBadge status={ev.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="font-mono font-semibold">{ev.httpStatus ?? '—'}</span> ·{' '}
                      {ev.responseText ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{ev.retryCount}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-500">
                      {formatTime(ev.deliveredAt ?? ev.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setInspectPayload(ev.payload)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Code2 className="h-3 w-3" /> 报文
                        </button>
                        <button
                          onClick={() => handleRetryEvent(ev.id)}
                          className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-900 hover:bg-zinc-200/80"
                        >
                          <RotateCcw className="h-3 w-3" /> 重推
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Mock Data Middle Platform DWS Warehouse */}
      {subTab === 'warehouse' && (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 bg-zinc-50/80 px-5 py-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950">
              <Database className="h-4 w-4 text-zinc-700" />
              内置仿真数据中台数仓表：
              <span className="font-mono">dws_evalmesh_run_metrics_di</span>
            </div>
            <span className="text-[11px] text-zinc-900">
              每次评测完成后实时接收标准化宽表行，直接供给 BI 驾驶舱与血缘追踪
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">项目编码 / 版本</th>
                  <th className="px-4 py-3 font-medium">数据集 / 血缘快照</th>
                  <th className="px-4 py-3 font-medium">综合分</th>
                  <th className="px-4 py-3 font-medium">通过率</th>
                  <th className="px-4 py-3 font-medium">P95 延迟</th>
                  <th className="px-4 py-3 font-medium">门禁裁决</th>
                  <th className="px-4 py-3 font-medium">入仓时间</th>
                  <th className="px-4 py-3 font-medium">原始宽表 JSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {warehouse.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono">
                      <div className="font-semibold text-slate-900">{row.projectCode}</div>
                      <div className="text-[11px] text-slate-500">{row.targetVersion}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div className="text-slate-700">{row.datasetCode}</div>
                      <div className="text-zinc-700">{row.lineageSnapshotId}</div>
                    </td>
                    <td className="px-4 py-3">
                      <ScorePill score={row.overallScore} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">{row.passRate.toFixed(1)}%</td>
                    <td className="px-4 py-3 tabular-nums">{row.p95LatencyMs} ms</td>
                    <td className="px-4 py-3">
                      <VerdictBadge verdict={row.gateVerdict} />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500">
                      {formatTime(row.ingestedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setInspectPayload(row.payload)}
                        className="text-zinc-700 hover:underline font-medium"
                      >
                        查看宽表事件
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: External Project Online Telemetry Traces */}
      {subTab === 'telemetry' && (
        <div className="space-y-3">
          {telemetry.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareWarning
                    className={`h-4 w-4 ${
                      t.userFeedback === 'thumbs_down' || t.userFeedback === 'error'
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  />
                  <span className="font-semibold text-slate-900">{t.projectName}</span>
                  <span className="font-mono text-slate-500">{t.version}</span>
                  <span className="font-mono text-[11px] text-slate-400">trace: {t.traceId}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      t.userFeedback === 'thumbs_down'
                        ? 'bg-rose-50 text-rose-700'
                        : t.userFeedback === 'thumbs_up'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t.userFeedback === 'thumbs_down'
                      ? '用户点踩 / 异常'
                      : t.userFeedback === 'thumbs_up'
                        ? '正向好评'
                        : t.userFeedback}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {t.promotedDatasetId ? (
                    <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      已沉淀至回归评测集
                    </span>
                  ) : (
                    <button
                      onClick={() => {
                        setPromoteTarget(t);
                        setPromoteForm((p) => ({
                          ...p,
                          expectedAnswer: '',
                          keywords: '',
                        }));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200/90 bg-teal-50/80 px-3 py-1.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100/80 transition"
                    >
                      <Sparkles className="h-3 w-3 text-teal-700" />
                      沉淀为回归评测用例
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="min-w-0 rounded-lg bg-slate-50 p-2.5">
                  <div className="mb-1 text-[10px] font-semibold text-slate-400">线上输入 Input</div>
                  <div className="break-all font-mono text-[11px] leading-relaxed text-slate-800">
                    {JSON.stringify(t.input)}
                  </div>
                </div>
                <div className="min-w-0 rounded-lg bg-rose-50/40 p-2.5">
                  <div className="mb-1 text-[10px] font-semibold text-rose-500">
                    线上实际回复 Output ({t.latencyMs}ms)
                  </div>
                  <div className="break-all font-mono text-[11px] leading-relaxed text-slate-800">
                    {JSON.stringify(t.output)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inspect JSON Payload Modal */}
      <Modal
        open={Boolean(inspectPayload)}
        onClose={() => setInspectPayload(null)}
        title="数据中台标准宽表事件 Payload (eval.run.completed)"
        maxWidth="max-w-2xl"
      >
        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
          {JSON.stringify(inspectPayload, null, 2)}
        </pre>
      </Modal>

      {/* Promote Telemetry to Dataset Modal */}
      <Modal
        open={Boolean(promoteTarget)}
        onClose={() => setPromoteTarget(null)}
        title="将线上异常反馈沉淀为回归评测用例"
        subtitle="形成「线上 Bad Case 捕获 → 黄金集沉淀 → 后续版本自动防回归」的质量闭环"
      >
        <form onSubmit={handlePromote} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">目标评测数据集 *</label>
            <select
              required
              value={promoteForm.datasetId}
              onChange={(e) => setPromoteForm({ ...promoteForm, datasetId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">标注标准期望回答 *</label>
            <textarea
              required
              rows={3}
              value={promoteForm.expectedAnswer}
              onChange={(e) => setPromoteForm({ ...promoteForm, expectedAnswer: e.target.value })}
              placeholder="请输入该线上问题正确的标准回答..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">必含核心要点（逗号分隔）</label>
            <input
              value={promoteForm.keywords}
              onChange={(e) => setPromoteForm({ ...promoteForm, keywords: e.target.value })}
              placeholder="如 退回礼品卡, 不可提现"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPromoteTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              确认沉淀入库
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Upstream DataSource Modal */}
      <Modal
        open={sourceModal}
        onClose={() => setSourceModal(false)}
        title="注册上游数据中台数据源"
        subtitle="支持内置仿真源、标准 HTTP 拉取接口或 EDP OpenAPI 指标源"
      >
        <form onSubmit={handleCreateSource} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">数据源编码 *</label>
              <input
                required
                value={srcForm.code}
                onChange={(e) => setSrcForm({ ...srcForm, code: e.target.value })}
                placeholder="如 src_order_qa_dwd"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">数据源名称 *</label>
              <input
                required
                value={srcForm.name}
                onChange={(e) => setSrcForm({ ...srcForm, name: e.target.value })}
                placeholder="如 售后质检抽样宽表"
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">所属数据平台</label>
              <input
                required
                value={srcForm.platformName}
                onChange={(e) => setSrcForm({ ...srcForm, platformName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">连接器协议</label>
              <select
                value={srcForm.connectorType}
                onChange={(e) =>
                  setSrcForm({
                    ...srcForm,
                    connectorType: e.target.value as 'mock-dataplatform' | 'http-pull' | 'edp-api-pull',
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="mock-dataplatform">mock-dataplatform (仿真)</option>
                <option value="http-pull">http-pull (HTTP JSON 拉取)</option>
                <option value="edp-api-pull">edp-api-pull (EDP 指标接口)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">源表名 *</label>
              <input
                required
                value={srcForm.sourceTable}
                onChange={(e) => setSrcForm({ ...srcForm, sourceTable: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">业务域</label>
              <input
                value={srcForm.domain}
                onChange={(e) => setSrcForm({ ...srcForm, domain: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">拉取 Endpoint *</label>
            <input
              required
              value={srcForm.endpointUrl}
              onChange={(e) => setSrcForm({ ...srcForm, endpointUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">说明</label>
            <input
              value={srcForm.description}
              onChange={(e) => setSrcForm({ ...srcForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSourceModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              确认注册
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Downstream DataSink Modal */}
      <Modal
        open={sinkModal}
        onClose={() => setSinkModal(false)}
        title="新增下游数据回流通道"
        subtitle="每次评测完成后通过 Outbox 可靠投递机制自动写入数仓宽表或外部 Webhook"
      >
        <form onSubmit={handleCreateSink} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">通道编码 *</label>
              <input
                required
                value={snkForm.code}
                onChange={(e) => setSnkForm({ ...snkForm, code: e.target.value })}
                placeholder="如 sink_bi_webhook"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">通道名称 *</label>
              <input
                required
                value={snkForm.name}
                onChange={(e) => setSnkForm({ ...snkForm, name: e.target.value })}
                placeholder="如 数仓 DWS 实时入仓通道"
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">目标平台</label>
              <input
                required
                value={snkForm.platformName}
                onChange={(e) => setSnkForm({ ...snkForm, platformName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">投递方式</label>
              <select
                value={snkForm.sinkType}
                onChange={(e) => {
                  const nextType = e.target.value as
                    | 'mock-dataplatform'
                    | 'http-webhook'
                    | 'riskshield-feedback';
                  if (nextType === 'riskshield-feedback') {
                    setSnkForm({
                      ...snkForm,
                      sinkType: nextType,
                      platformName: 'RiskShield-盾脉安全风控中台',
                      targetTable: 'trimesh_eval_feedback',
                      endpointUrl: 'https://risk.zystop.cn/api/v1/open/trimesh/eval-feedback',
                    });
                  } else {
                    setSnkForm({ ...snkForm, sinkType: nextType });
                  }
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="mock-dataplatform">mock-dataplatform (内置仿真数仓)</option>
                <option value="http-webhook">http-webhook (真实 HTTP 推送)</option>
                <option value="riskshield-feedback">
                  riskshield-feedback (RiskShield 安全风控中台反向收紧)
                </option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">目标表名 *</label>
            <input
              required
              value={snkForm.targetTable}
              onChange={(e) => setSnkForm({ ...snkForm, targetTable: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">接收 Endpoint URL *</label>
            <input
              required
              value={snkForm.endpointUrl}
              onChange={(e) => setSnkForm({ ...snkForm, endpointUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSinkModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
            >
              保存通道
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除${deleteTarget?.type === 'source' ? '上游数据源' : '下游回流通道'}「${deleteTarget?.name ?? ''}」`}
        description="确认删除该数据互联通道？若已有数据集绑定此源表，数据集的 sourceId 将自动置空并保留既有样本。"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
