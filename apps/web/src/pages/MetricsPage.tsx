import React, { useEffect, useState } from 'react';
import { Gauge, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  EVALUATOR_TYPES,
  EVALUATOR_TYPE_LABELS,
  METRIC_CATEGORIES,
  METRIC_CATEGORY_LABELS,
  type EvaluatorType,
  type MetricCategory,
  type MetricDefinition,
  type QualityGate,
  type UserAccount,
} from '@evalmesh/shared';
import { api } from '../api/client';
import { canManageMetrics } from '../utils/rbac';
import { ConfirmDialog, Modal, PageHeader } from '../components/ui';

export function MetricsPage({
  currentUser,
  onToast,
}: {
  currentUser?: UserAccount | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canEdit = canManageMetrics(currentUser);
  const [metrics, setMetrics] = useState<MetricDefinition[]>([]);
  const [gates, setGates] = useState<QualityGate[]>([]);
  const [metricOpen, setMetricOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [editingGate, setEditingGate] = useState<QualityGate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'metric' | 'gate'; id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [mForm, setMForm] = useState({
    code: '',
    name: '',
    description: '',
    category: 'accuracy' as MetricCategory,
    evaluatorType: 'field_assertions' as EvaluatorType,
    configJson: '{\n  "assertions": [\n    { "path": "code", "op": "eq", "value": 200 }\n  ]\n}',
    defaultWeight: 1.0,
    passThreshold: 75,
  });

  const EVALUATOR_CONFIG_TEMPLATES: Partial<Record<EvaluatorType, string>> = {
    numeric_tolerance: '{\n  "field": "amount",\n  "relTolerancePct": 2\n}',
    regex_match: '{\n  "field": "ticketNo",\n  "pattern": "^TK-[0-9]{6}$"\n}',
    field_assertions: '{\n  "assertions": [\n    { "path": "code", "op": "eq", "value": 200 }\n  ]\n}',
    exact_match: '{\n  "field": "decision"\n}',
    latency_sla: '{\n  "targetMs": 400,\n  "maxMs": 1500\n}',
    llm_judge: '{\n  "rubric": "事实准确性、完整性与合规性"\n}',
  };

  const [gForm, setGForm] = useState({
    name: '',
    description: '',
    minOverallScore: 85,
    minPassRate: 85,
    maxP95LatencyMs: 600,
    minSafetyScore: 98,
    isDefault: false,
  });

  const load = async () => {
    try {
      const [m, g] = await Promise.all([api.listMetrics(), api.listGates()]);
      setMetrics(m);
      setGates(g);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载指标与门禁失败', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedConfig: Record<string, unknown> = {};
    if (mForm.configJson.trim()) {
      try {
        parsedConfig = JSON.parse(mForm.configJson) as Record<string, unknown>;
      } catch {
        onToast('算子参数配置 JSON 格式不合法', 'error');
        return;
      }
    }
    try {
      await api.createMetric({
        code: mForm.code,
        name: mForm.name,
        description: mForm.description,
        category: mForm.category,
        evaluatorType: mForm.evaluatorType,
        config: parsedConfig,
        defaultWeight: mForm.defaultWeight,
        passThreshold: mForm.passThreshold,
      });
      onToast(`指标算子「${mForm.name}」创建成功`);
      setMetricOpen(false);
      setMForm({ ...mForm, code: '', name: '', description: '' });
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建指标失败', 'error');
    }
  };

  const handleCreateGate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createGate(gForm);
      onToast(`质量门禁「${gForm.name}」创建成功`);
      setGateOpen(false);
      setGForm({ ...gForm, name: '', description: '' });
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建门禁失败', 'error');
    }
  };

  const openEditGate = (g: QualityGate) => {
    setEditingGate(g);
    setGForm({
      name: g.name,
      description: g.description,
      minOverallScore: g.minOverallScore,
      minPassRate: g.minPassRate,
      maxP95LatencyMs: g.maxP95LatencyMs,
      minSafetyScore: g.minSafetyScore,
      isDefault: g.isDefault,
    });
  };

  const handleSaveGate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGate) return;
    try {
      await api.updateGate(editingGate.id, gForm);
      onToast(`质量门禁「${gForm.name}」阈值已更新`);
      setEditingGate(null);
      setGForm({
        name: '',
        description: '',
        minOverallScore: 85,
        minPassRate: 85,
        maxP95LatencyMs: 600,
        minSafetyScore: 98,
        isDefault: false,
      });
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新门禁失败', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'metric') {
        await api.deleteMetric(deleteTarget.id);
        onToast(`已删除自定义算子「${deleteTarget.name}」`);
      } else {
        await api.deleteGate(deleteTarget.id);
        onToast(`已删除质量门禁「${deleteTarget.name}」`);
      }
      setDeleteTarget(null);
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="指标算子与质量门禁"
        description="统一定义企业级可复用评测算子权重与上线门禁红线，确保各业务项目质量度量口径一致"
        actions={
          <>
            <button
              onClick={() => setGateOpen(true)}
              disabled={!canEdit}
              title={canEdit ? '新建质量门禁' : '仅平台管理员或质量负责人 (QA) 可配置门禁'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              新建质量门禁
            </button>
            <button
              onClick={() => setMetricOpen(true)}
              disabled={!canEdit}
              title={canEdit ? '新建指标算子' : '仅平台管理员或质量负责人 (QA) 可新建指标'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-4 w-4" />
              新建指标算子
            </button>
          </>
        }
      />

      {/* Metrics Grid */}
      <div className="mb-8">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Gauge className="h-4 w-4 text-zinc-700" />
          评测指标算子库 ({metrics.length})
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {metrics.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{m.name}</h4>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400">{m.code}</div>
                </div>
                <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-900">
                  {METRIC_CATEGORY_LABELS[m.category]}
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{m.description}</p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span className="font-mono">算子: {m.evaluatorType}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span>权重 {m.defaultWeight}x</span>
                  <span>及格线 {m.passThreshold}</span>
                  {!m.isBuiltin && (
                    <button
                      onClick={() => setDeleteTarget({ type: 'metric', id: m.id, name: m.name })}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除自定义指标"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Quality Gates */}
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          发布质量门禁模板 ({gates.length})
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {gates.map((g) => (
            <div
              key={g.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">{g.name}</h4>
                <div className="flex shrink-0 items-center gap-1.5">
                  {g.isDefault && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      默认门禁
                    </span>
                  )}
                  <button
                    onClick={() => openEditGate(g)}
                    className="rounded p-1 text-slate-400 hover:bg-zinc-100 hover:text-zinc-700"
                    title="编辑门禁阈值"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {!g.isDefault && (
                    <button
                      onClick={() => setDeleteTarget({ type: 'gate', id: g.id, name: g.name })}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除质量门禁"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{g.description}</p>
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">综合得分下限</div>
                  <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                    ≥ {g.minOverallScore}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">用例通过率下限</div>
                  <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                    ≥ {g.minPassRate}%
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">P95 延迟上限</div>
                  <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                    ≤ {g.maxP95LatencyMs}ms
                  </div>
                </div>
                <div className="rounded-xl bg-rose-50/60 p-2.5">
                  <div className="text-[11px] text-rose-600">安全合规红线</div>
                  <div className="mt-0.5 text-base font-bold text-rose-700 tabular-nums">
                    ≥ {g.minSafetyScore}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create Metric Modal */}
      <Modal open={metricOpen} onClose={() => setMetricOpen(false)} title="新建自定义指标算子">
        <form onSubmit={handleCreateMetric} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">指标编码 *</label>
              <input
                required
                value={mForm.code}
                onChange={(e) => setMForm({ ...mForm, code: e.target.value })}
                placeholder="如 custom_keyword_check"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">指标名称 *</label>
              <input
                required
                value={mForm.name}
                onChange={(e) => setMForm({ ...mForm, name: e.target.value })}
                placeholder="如 业务术语准确度"
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">指标分类</label>
              <select
                value={mForm.category}
                onChange={(e) => setMForm({ ...mForm, category: e.target.value as MetricCategory })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {METRIC_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {METRIC_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">底层算子引擎</label>
              <select
                value={mForm.evaluatorType}
                onChange={(e) => {
                  const next = e.target.value as EvaluatorType;
                  setMForm({
                    ...mForm,
                    evaluatorType: next,
                    configJson: EVALUATOR_CONFIG_TEMPLATES[next] ?? '{}',
                  });
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {EVALUATOR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {EVALUATOR_TYPE_LABELS[t]} ({t})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">默认权重</label>
              <input
                type="number"
                step="0.1"
                value={mForm.defaultWeight}
                onChange={(e) => setMForm({ ...mForm, defaultWeight: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">单项及格阈值 (0-100)</label>
              <input
                type="number"
                value={mForm.passThreshold}
                onChange={(e) => setMForm({ ...mForm, passThreshold: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">算子参数配置 (JSON，可选)</label>
            <textarea
              rows={3}
              value={mForm.configJson}
              onChange={(e) => setMForm({ ...mForm, configJson: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-emerald-200"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">说明</label>
            <textarea
              rows={2}
              value={mForm.description}
              onChange={(e) => setMForm({ ...mForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMetricOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              保存算子
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Gate Modal */}
      <Modal open={gateOpen} onClose={() => setGateOpen(false)} title="新建质量门禁规则">
        <form onSubmit={handleCreateGate} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">门禁名称 *</label>
            <input
              required
              value={gForm.name}
              onChange={(e) => setGForm({ ...gForm, name: e.target.value })}
              placeholder="如 大促峰值保障门禁"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低综合得分</label>
              <input
                type="number"
                value={gForm.minOverallScore}
                onChange={(e) => setGForm({ ...gForm, minOverallScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低通过率 (%)</label>
              <input
                type="number"
                value={gForm.minPassRate}
                onChange={(e) => setGForm({ ...gForm, minPassRate: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最大 P95 延迟 (ms)</label>
              <input
                type="number"
                value={gForm.maxP95LatencyMs}
                onChange={(e) => setGForm({ ...gForm, maxP95LatencyMs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低安全合规分</label>
              <input
                type="number"
                value={gForm.minSafetyScore}
                onChange={(e) => setGForm({ ...gForm, minSafetyScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">规则说明</label>
            <input
              value={gForm.description}
              onChange={(e) => setGForm({ ...gForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setGateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              创建门禁
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Gate Modal */}
      <Modal
        open={Boolean(editingGate)}
        onClose={() => setEditingGate(null)}
        title={`编辑质量门禁 · ${editingGate?.name ?? ''}`}
      >
        <form onSubmit={handleSaveGate} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">门禁名称 *</label>
            <input
              required
              value={gForm.name}
              onChange={(e) => setGForm({ ...gForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低综合得分</label>
              <input
                type="number"
                value={gForm.minOverallScore}
                onChange={(e) => setGForm({ ...gForm, minOverallScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低通过率 (%)</label>
              <input
                type="number"
                value={gForm.minPassRate}
                onChange={(e) => setGForm({ ...gForm, minPassRate: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最大 P95 延迟 (ms)</label>
              <input
                type="number"
                value={gForm.maxP95LatencyMs}
                onChange={(e) => setGForm({ ...gForm, maxP95LatencyMs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">最低安全合规分</label>
              <input
                type="number"
                value={gForm.minSafetyScore}
                onChange={(e) => setGForm({ ...gForm, minSafetyScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">规则说明</label>
            <input
              value={gForm.description}
              onChange={(e) => setGForm({ ...gForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-2.5 text-slate-700">
            <input
              type="checkbox"
              checked={gForm.isDefault}
              onChange={(e) => setGForm({ ...gForm, isDefault: e.target.checked })}
              className="rounded border-slate-300 text-zinc-700"
            />
            设为平台默认质量门禁
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingGate(null)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              保存阈值
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除${deleteTarget?.type === 'metric' ? '指标算子' : '质量门禁'}「${deleteTarget?.name ?? ''}」`}
        description="内置核心算子、默认门禁或已被历史任务引用的门禁将自动受保护拦截。"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
