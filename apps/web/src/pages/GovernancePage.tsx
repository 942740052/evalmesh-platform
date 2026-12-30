import React, { useEffect, useState } from 'react';
import { BellRing, CalendarClock, Play, Plus, RefreshCw, Send, ShieldAlert, Trash2 } from 'lucide-react';
import {
  ALERT_CHANNEL_LABELS,
  ALERT_CHANNEL_TYPES,
  type AlertChannel,
  type AlertChannelType,
  type AlertLog,
  type Dataset,
  type EvalSchedule,
  type MetricDefinition,
  type Project,
  type UserAccount,
} from '@evalmesh/shared';
import { api } from '../api/client';
import { canManageGovernance } from '../utils/rbac';
import { ConfirmDialog, Modal, PageHeader, VerdictBadge, formatTime } from '../components/ui';

export function GovernancePage({
  currentUser,
  onToast,
}: {
  currentUser?: UserAccount | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canGov = canManageGovernance(currentUser);
  const [subTab, setSubTab] = useState<'schedules' | 'channels' | 'logs'>('schedules');
  const [schedules, setSchedules] = useState<EvalSchedule[]>([]);
  const [channels, setChannels] = useState<AlertChannel[]>([]);
  const [logs, setLogs] = useState<AlertLog[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [metrics, setMetrics] = useState<MetricDefinition[]>([]);

  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [testingChannelId, setTestingChannelId] = useState<string | null>(null);
  const [scheduleModal, setScheduleModal] = useState(false);
  const [channelModal, setChannelModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'schedule' | 'channel';
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [sForm, setSForm] = useState({
    name: '',
    projectId: '',
    targetVersion: 'v2.3.0-rc1',
    datasetId: '',
    cronExpr: '0 9 * * *',
    intervalMinutes: 1440,
    metricCodes: ['semantic_similarity', 'keyword_coverage', 'llm_judge_rubric', 'safety_guard'],
  });

  const [cForm, setCForm] = useState({
    name: '',
    channelType: 'feishu' as AlertChannelType,
    webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/demo-token',
    triggerOn: ['BLOCK', 'WARN'] as Array<'WARN' | 'BLOCK'>,
  });

  const loadAll = async () => {
    try {
      const [sch, ch, lg, prj, ds, met] = await Promise.all([
        api.listSchedules(),
        api.listAlertChannels(),
        api.listAlertLogs(),
        api.listProjects(),
        api.listDatasets(),
        api.listMetrics(),
      ]);
      setSchedules(sch);
      setChannels(ch);
      setLogs(lg);
      setProjects(prj);
      setDatasets(ds);
      setMetrics(met);
      setSForm((prev) => ({
        ...prev,
        projectId: prev.projectId || prj[0]?.id || '',
        datasetId: prev.datasetId || ds[0]?.id || '',
      }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载治理数据失败', 'error');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleTriggerSchedule = async (sch: EvalSchedule) => {
    setTriggeringId(sch.id);
    try {
      const run = await api.triggerSchedule(sch.id);
      onToast(
        `巡检「${sch.name}」执行完成：${run.runNo} 得分 ${run.overallScore.toFixed(1)}，门禁 ${run.gateVerdict}`,
        run.gateVerdict === 'BLOCK' ? 'error' : 'success',
      );
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '触发巡检失败', 'error');
    } finally {
      setTriggeringId(null);
    }
  };

  const handleToggleSchedule = async (sch: EvalSchedule) => {
    try {
      const res = await api.toggleSchedule(sch.id);
      onToast(`巡检计划「${sch.name}」已${res.enabled ? '启用' : '暂停'}`);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '切换失败', 'error');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSchedule(sForm);
      onToast(`定时巡检计划「${sForm.name}」已创建`);
      setScheduleModal(false);
      setSForm((p) => ({ ...p, name: '' }));
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建巡检失败', 'error');
    }
  };

  const handleToggleChannel = async (ch: AlertChannel) => {
    try {
      const res = await api.toggleAlertChannel(ch.id);
      onToast(`告警通道「${ch.name}」已${res.enabled ? '启用' : '停用'}`);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '切换失败', 'error');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createAlertChannel(cForm);
      onToast(`告警通道「${cForm.name}」已添加`);
      setChannelModal(false);
      setCForm((p) => ({ ...p, name: '' }));
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建告警通道失败', 'error');
    }
  };

  const handleTestChannel = async (ch: AlertChannel) => {
    setTestingChannelId(ch.id);
    try {
      const res = await api.testAlertChannel(ch.id);
      onToast(
        res.status === 'SENT'
          ? `测试推送成功（${ch.name}）：${res.responseText}`
          : `测试推送失败（${ch.name}）：${res.responseText}`,
        res.status === 'SENT' ? 'success' : 'error',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '测试推送失败', 'error');
    } finally {
      setTestingChannelId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'schedule') {
        await api.deleteSchedule(deleteTarget.id);
        onToast(`已删除定时巡检计划「${deleteTarget.name}」`);
      } else {
        await api.deleteAlertChannel(deleteTarget.id);
        onToast(`已删除告警通道「${deleteTarget.name}」`);
      }
      setDeleteTarget(null);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="定时巡检与门禁告警治理"
        description="按 Cron 计划定期对核心线上项目自动拨测（支持 LLM-as-a-Judge 多维裁判），门禁异常自动推送飞书/钉钉/企微告警"
        actions={
          <>
            <button
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </button>
            <button
              onClick={() => setChannelModal(true)}
              disabled={!canGov}
              title={canGov ? '新增告警通道' : '仅管理员或质量负责人 (QA) 可管理告警'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-200/80 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <BellRing className="h-3.5 w-3.5" />
              新增告警通道
            </button>
            <button
              onClick={() => setScheduleModal(true)}
              disabled={!canGov}
              title={canGov ? '新建巡检计划' : '仅管理员或质量负责人 (QA) 可管理巡检'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-4 w-4" />
              新建巡检计划
            </button>
          </>
        }
      />

      {/* Sub Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'schedules', label: `定时拨测巡检 (${schedules.length})` },
          { id: 'channels', label: `告警机器人通道 (${channels.length})` },
          { id: 'logs', label: `门禁告警历史 (${logs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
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

      {/* Tab 1: Schedules */}
      {subTab === 'schedules' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {schedules.map((sch) => (
            <div
              key={sch.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-zinc-700" />
                    <h3 className="text-sm font-semibold text-slate-900">{sch.name}</h3>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    Cron: {sch.cronExpr} · 每 {sch.intervalMinutes} 分钟 · 版本 {sch.targetVersion}
                  </div>
                </div>
                <VerdictBadge verdict={sch.lastVerdict} />
              </div>

              <div className="mt-3 rounded-xl bg-slate-50 p-3 space-y-1 text-[11px] text-slate-600">
                <div>
                  被测项目：<span className="font-semibold text-slate-800">{sch.projectName}</span>
                </div>
                <div>
                  评测数据集：<span className="font-semibold text-slate-800">{sch.datasetName}</span>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {sch.metricCodes.map((mc) => (
                    <span
                      key={mc}
                      className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-900"
                    >
                      {mc}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  上次巡检：{formatTime(sch.lastTriggeredAt)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleSchedule(sch)}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                      sch.enabled
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {sch.enabled ? '巡检启用中' : '已暂停'}
                  </button>
                  <button
                    onClick={() => handleTriggerSchedule(sch)}
                    disabled={triggeringId === sch.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-200/90 bg-teal-50/80 px-3 py-1.5 font-medium text-teal-800 hover:bg-teal-100/80 disabled:opacity-50 transition"
                  >
                    <Play className="h-3 w-3 text-teal-700" />
                    {triggeringId === sch.id ? '巡检中...' : '立即执行巡检'}
                  </button>
                  <button
                    onClick={() => setDeleteTarget({ type: 'schedule', id: sch.id, name: sch.name })}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="删除巡检计划"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Alert Channels */}
      {subTab === 'channels' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {channels.map((ch) => (
            <div
              key={ch.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <BellRing className="h-4 w-4 text-amber-500" />
                    <h3 className="text-sm font-semibold text-slate-900">{ch.name}</h3>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {ALERT_CHANNEL_LABELS[ch.channelType]}
                    </span>
                  </div>
                  <div className="mt-1.5 break-all font-mono text-[11px] text-slate-500">
                    {ch.webhookUrl}
                  </div>
                </div>
                <button
                  onClick={() => handleToggleChannel(ch)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                    ch.enabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  {ch.enabled ? '已启用' : '已停用'}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-2">
                  <span>触发条件：</span>
                  {ch.triggerOn.map((v) => (
                    <VerdictBadge key={v} verdict={v} />
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleTestChannel(ch)}
                    disabled={testingChannelId === ch.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-900 hover:bg-zinc-200/80 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    {testingChannelId === ch.id ? '测试中...' : '测试推送'}
                  </button>
                  <button
                    onClick={() => setDeleteTarget({ type: 'channel', id: ch.id, name: ch.name })}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="删除告警通道"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Alert Logs */}
      {subTab === 'logs' && (
        <div className="space-y-3">
          {logs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
              暂无门禁告警记录
            </div>
          ) : (
            logs.map((lg) => (
              <div
                key={lg.id}
                className="rounded-2xl border border-rose-200/70 bg-white p-4 shadow-xs text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-rose-500" />
                    <span className="font-semibold text-slate-900">{lg.title}</span>
                    <VerdictBadge verdict={lg.verdict} />
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        lg.status === 'SENT'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {lg.status === 'SENT' ? '已送达' : '发送失败'}
                    </span>
                    <span>{lg.channelName}</span>
                    <span>{formatTime(lg.createdAt)}</span>
                  </div>
                </div>
                <pre className="mt-2.5 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
                  {lg.content}
                </pre>
                {lg.responseText && (
                  <div className="mt-2 text-[11px] text-slate-500">回执：{lg.responseText}</div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Create Schedule Modal */}
      <Modal open={scheduleModal} onClose={() => setScheduleModal(false)} title="新建定时拨测巡检计划">
        <form onSubmit={handleCreateSchedule} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">巡检计划名称 *</label>
            <input
              required
              value={sForm.name}
              onChange={(e) => setSForm({ ...sForm, name: e.target.value })}
              placeholder="如 营销文案每日安全合规巡检"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">目标项目</label>
              <select
                value={sForm.projectId}
                onChange={(e) => setSForm({ ...sForm, projectId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">评测数据集</label>
              <select
                value={sForm.datasetId}
                onChange={(e) => setSForm({ ...sForm, datasetId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">待测版本号</label>
              <input
                required
                value={sForm.targetVersion}
                onChange={(e) => setSForm({ ...sForm, targetVersion: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Cron 表达式</label>
              <input
                required
                value={sForm.cronExpr}
                onChange={(e) => setSForm({ ...sForm, cronExpr: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">绑定指标算子</label>
            <div className="flex flex-wrap gap-1.5">
              {metrics.map((m) => {
                const active = sForm.metricCodes.includes(m.code);
                return (
                  <button
                    type="button"
                    key={m.code}
                    onClick={() =>
                      setSForm((prev) => ({
                        ...prev,
                        metricCodes: active
                          ? prev.metricCodes.length > 1
                            ? prev.metricCodes.filter((c) => c !== m.code)
                            : prev.metricCodes
                          : [...prev.metricCodes, m.code],
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                      active
                        ? 'border-teal-600/60 bg-zinc-100 text-zinc-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {m.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setScheduleModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              创建计划
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Alert Channel Modal */}
      <Modal open={channelModal} onClose={() => setChannelModal(false)} title="新增门禁告警通道">
        <form onSubmit={handleCreateChannel} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">通道名称 *</label>
            <input
              required
              value={cForm.name}
              onChange={(e) => setCForm({ ...cForm, name: e.target.value })}
              placeholder="如 核心交易研发钉钉群"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">通道类型</label>
            <select
              value={cForm.channelType}
              onChange={(e) =>
                setCForm({ ...cForm, channelType: e.target.value as AlertChannelType })
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              {ALERT_CHANNEL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ALERT_CHANNEL_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">Webhook URL *</label>
            <input
              required
              value={cForm.webhookUrl}
              onChange={(e) => setCForm({ ...cForm, webhookUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setChannelModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              保存通道
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除${deleteTarget?.type === 'schedule' ? '定时巡检计划' : '告警通道'}「${deleteTarget?.name ?? ''}」`}
        description="删除后将立即停止关联调度或告警推送，且无法恢复。确认删除？"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
