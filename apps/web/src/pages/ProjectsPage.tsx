import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  FolderGit2,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  ADAPTER_TYPES,
  ADAPTER_TYPE_LABELS,
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  type AdapterType,
  type Project,
  type ProjectType,
} from '@evalmesh/shared';
import { api } from '../api/client';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  ScorePill,
  VerdictBadge,
} from '../components/ui';

export function ProjectsPage({
  onToast,
}: {
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [keyword, setKeyword] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [editProject, setEditProject] = useState<Project | null>(null);
  const [editForm, setEditForm] = useState({
    environment: '',
    baselineVersion: '',
    endpointUrl: '',
    authUrl: '',
    authUsername: '',
    authHeader: '',
  });
  const [guideProject, setGuideProject] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pingResult, setPingResult] = useState<
    Record<string, { reachable: boolean; latencyMs: number; statusText: string }>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    description: '',
    type: 'rag' as ProjectType,
    owner: 'AI 平台组',
    environment: 'staging',
    adapterType: 'builtin-simulator' as AdapterType,
    endpointUrl: 'simulator://cs-rag/v2/chat',
    simulatorProfile: 'cs-rag' as 'cs-rag' | 'risk-scorer' | 'marketing-llm',
    baselineVersion: 'v1.0.0',
  });

  const load = async () => {
    setLoading(true);
    try {
      setProjects(await api.listProjects({ type: typeFilter, keyword }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载项目失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [typeFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createProject({
        code: form.code.trim(),
        name: form.name.trim(),
        description: form.description.trim(),
        type: form.type,
        owner: form.owner.trim(),
        environment: form.environment.trim(),
        adapterType: form.adapterType,
        endpointUrl: form.endpointUrl.trim(),
        adapterConfig:
          form.adapterType === 'builtin-simulator'
            ? { simulatorProfile: form.simulatorProfile, timeoutMs: 8000 }
            : { timeoutMs: 12000 },
        baselineVersion: form.baselineVersion.trim(),
      });
      onToast(`项目「${form.name}」注册成功，已自动签发 Open API Key`);
      setCreateOpen(false);
      setForm({
        ...form,
        code: '',
        name: '',
        description: '',
      });
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建项目失败', 'error');
    }
  };

  const handlePing = async (p: Project) => {
    try {
      const res = await api.pingProject(p.id);
      setPingResult((prev) => ({ ...prev, [p.id]: res }));
      onToast(
        res.reachable
          ? `${p.name} 连通正常 (${res.latencyMs}ms)`
          : `${p.name} 探测异常：${res.statusText}`,
        res.reachable ? 'success' : 'error',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '探测失败', 'error');
    }
  };

  const handleRotateKey = async (p: Project) => {
    try {
      await api.rotateProjectKey(p.id);
      onToast(`已为「${p.name}」重置 Open API Key`);
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重置失败', 'error');
    }
  };

  const handleToggleStatus = async (p: Project) => {
    const nextStatus = p.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await api.updateProject(p.id, { status: nextStatus });
      onToast(`项目「${p.name}」已${nextStatus === 'ACTIVE' ? '恢复运行' : '暂停接入'}`);
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '切换状态失败', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteTarget.id);
      onToast(`已删除接入项目「${deleteTarget.name}」及其关联记录`);
      setDeleteTarget(null);
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除项目失败（需管理员权限）', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const copyText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    onToast('已复制到剪贴板');
    setTimeout(() => setCopiedId(null), 1500);
  };

  const openEditModal = (p: Project) => {
    const rawAuth = p.adapterConfig.headers?.Authorization ?? '';
    const isMasked = rawAuth.includes('••••');
    setEditProject(p);
    setEditForm({
      environment: p.environment,
      baselineVersion: p.baselineVersion,
      endpointUrl: p.endpointUrl,
      authUrl: p.adapterConfig.authUrl ?? '',
      authUsername: p.adapterConfig.authUsername ?? '',
      authHeader: isMasked ? '' : rawAuth,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProject) return;
    try {
      const nextHeaders = { ...(editProject.adapterConfig.headers ?? {}) };
      if (editForm.authHeader.trim()) {
        nextHeaders.Authorization = editForm.authHeader.trim().startsWith('Bearer ')
          ? editForm.authHeader.trim()
          : `Bearer ${editForm.authHeader.trim()}`;
      }

      let nextAuthUrl = editForm.authUrl.trim();
      if (editProject.adapterType === 'kba-sse' && !nextAuthUrl && editForm.endpointUrl.startsWith('http')) {
        try {
          nextAuthUrl = new URL('/api/auth/login', editForm.endpointUrl).toString();
        } catch {
          // ignore
        }
      }

      await api.updateProject(editProject.id, {
        environment: editForm.environment.trim(),
        baselineVersion: editForm.baselineVersion.trim(),
        endpointUrl: editForm.endpointUrl.trim(),
        adapterConfig: {
          ...editProject.adapterConfig,
          ...(nextAuthUrl ? { authUrl: nextAuthUrl } : {}),
          ...(editForm.authUsername.trim() ? { authUsername: editForm.authUsername.trim() } : {}),
          headers: nextHeaders,
        },
      });
      onToast(`已更新「${editProject.name}」的远程连接配置`);
      setEditProject(null);
      void load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新配置失败', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="接入项目管理"
        description="纳管各类 AI 应用、RAG 问答、风控算法及核心业务接口，提供多态目标适配器、连通探测与 SDK/CI 接入凭证"
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
          >
            <Plus className="h-4 w-4" />
            注册新接入项目
          </button>
        }
      />

      {/* Filter Bar */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', ...PROJECT_TYPES] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                typeFilter === t
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {t === 'all' ? '全部项目' : PROJECT_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="搜索项目名 / 编码 / 负责人..."
              className="w-60 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            onClick={load}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Project Cards */}
      {loading && projects.length === 0 ? (
        <LoadingSkeleton variant="cards" count={4} />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="暂无符合条件的接入项目"
          description="点击右上角或下方按钮注册业务服务、AI Agent 或数据中台指标接口，自动签发专属 Open API Key。"
          actionLabel="注册新接入项目"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {projects.map((p) => {
          const ping = pingResult[p.id];
          const isPaused = p.status === 'PAUSED';
          return (
            <div
              key={p.id}
              className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
                isPaused
                  ? 'border-slate-200 opacity-85'
                  : 'border-slate-200/80 hover:border-indigo-200 hover:shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">{p.name}</h3>
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                      {PROJECT_TYPE_LABELS[p.type]}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                      {p.environment}
                    </span>
                    {isPaused && (
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
                        已暂停
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-400">
                    {p.code} · 负责人：{p.owner} · 基线版本：{p.baselineVersion}
                  </div>
                </div>
                <VerdictBadge verdict={p.stats?.latestVerdict} />
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                {p.description || '暂无项目描述'}
              </p>

              {/* Adapter & Endpoint Info */}
              <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs ring-1 ring-slate-100">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <Server className="h-3.5 w-3.5 text-indigo-500" />
                    {ADAPTER_TYPE_LABELS[p.adapterType]}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    累计评测 {p.stats?.runCount ?? 0} 次 · 最新分{' '}
                    <ScorePill score={p.stats?.latestScore} />
                  </span>
                </div>
                <div className="mt-1.5 truncate font-mono text-[11px] text-slate-500">
                  Endpoint: {p.endpointUrl}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 pt-2">
                  <div className="flex items-center gap-1.5 truncate font-mono text-[11px] text-slate-600">
                    <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="truncate">{p.apiKey}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => copyText(p.id, p.apiKey)}
                      className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70"
                    >
                      {copiedId === p.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => handleRotateKey(p)}
                      className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70"
                    >
                      重置密钥
                    </button>
                  </div>
                </div>
              </div>

              {/* Ping Status & Actions */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  {ping ? (
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        ping.reachable ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          ping.reachable ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      {ping.statusText} ({ping.latencyMs}ms)
                    </span>
                  ) : (
                    <span className="text-slate-400">尚未执行实时连通探测</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleToggleStatus(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                    title={isPaused ? '恢复项目接入' : '暂停项目接入'}
                  >
                    {isPaused ? (
                      <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                    )}
                    {isPaused ? '恢复' : '暂停'}
                  </button>
                  <button
                    onClick={() => openEditModal(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Settings2 className="h-3.5 w-3.5 text-indigo-600" />
                    编辑配置
                  </button>
                  <button
                    onClick={() => handlePing(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Radio className="h-3.5 w-3.5 text-emerald-600" />
                    连通性探测
                  </button>
                  <button
                    onClick={() => setGuideProject(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    SDK / CI 接入指引
                  </button>
                  <button
                    onClick={() => setDeleteTarget(p)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition"
                    title="删除项目"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除接入项目「${deleteTarget?.name ?? ''}」`}
        description="删除后将级联清理该项目下的全部历史评测任务、线上反馈记录与关联定时巡检计划，且无法恢复。确认继续？"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Create Project Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="注册新接入项目"
        subtitle="注册后自动签发专属 Open API Key，可用于 CI 质量门禁与线上样本回流"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">项目唯一编码 *</label>
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="如 proj_search_rank"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">项目名称 *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="如 站内搜索精排服务"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">项目类型</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as ProjectType })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
              >
                {PROJECT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PROJECT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">负责人</label>
              <input
                value={form.owner}
                onChange={(e) => setForm({ ...form, owner: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">当前基线版本</label>
              <input
                value={form.baselineVersion}
                onChange={(e) => setForm({ ...form, baselineVersion: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">目标适配器协议</label>
              <select
                value={form.adapterType}
                onChange={(e) => setForm({ ...form, adapterType: e.target.value as AdapterType })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
              >
                {ADAPTER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ADAPTER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            {form.adapterType === 'builtin-simulator' && (
              <div>
                <label className="mb-1 block font-medium text-slate-700">仿真器场景模板</label>
                <select
                  value={form.simulatorProfile}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      simulatorProfile: e.target.value as 'cs-rag' | 'risk-scorer' | 'marketing-llm',
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="cs-rag">智能客服 RAG 问答</option>
                  <option value="risk-scorer">信贷风控结构化决策</option>
                  <option value="marketing-llm">电商营销文案生成</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">目标服务 Endpoint URL *</label>
            <input
              required
              value={form.endpointUrl}
              onChange={(e) => setForm({ ...form, endpointUrl: e.target.value })}
              placeholder="https://your-service.internal/api/chat"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">项目说明</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="简述该项目的业务场景及与数据中台的依赖关系..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              确认注册
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Project Config Modal */}
      <Modal
        open={Boolean(editProject)}
        onClose={() => setEditProject(null)}
        title={`编辑接入配置 · ${editProject?.name ?? ''}`}
        subtitle="可直接改为阿里云公网域名或 IP 地址（例如 https://你的域名/api/chat），保存后即可远程连通探测与评测"
      >
        {editProject && (
          <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">运行环境标签</label>
                <input
                  required
                  value={editForm.environment}
                  onChange={(e) => setEditForm({ ...editForm, environment: e.target.value })}
                  placeholder="如 aliyun-prod"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">当前基线版本</label>
                <input
                  required
                  value={editForm.baselineVersion}
                  onChange={(e) => setEditForm({ ...editForm, baselineVersion: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">
                目标服务 Endpoint URL *
              </label>
              <input
                required
                value={editForm.endpointUrl}
                onChange={(e) => {
                  const url = e.target.value;
                  let derivedAuth = editForm.authUrl;
                  if (editProject.adapterType === 'kba-sse' && url.startsWith('http')) {
                    try {
                      derivedAuth = new URL('/api/auth/login', url).toString();
                    } catch {
                      // ignore partial URL while typing
                    }
                  }
                  setEditForm({ ...editForm, endpointUrl: url, authUrl: derivedAuth });
                }}
                placeholder="https://你的阿里云域名或IP/api/chat"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {editProject.adapterType === 'kba-sse' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    KBA 登录接口 (authUrl)
                  </label>
                  <input
                    value={editForm.authUrl}
                    onChange={(e) => setEditForm({ ...editForm, authUrl: e.target.value })}
                    placeholder="https://你的阿里云地址/api/auth/login"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">登录用户名</label>
                  <input
                    value={editForm.authUsername}
                    onChange={(e) => setEditForm({ ...editForm, authUsername: e.target.value })}
                    placeholder="如 admin"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="font-medium text-slate-700">
                  Authorization Bearer Token（可选，留空保持原配置或读取 .env）
                </label>
                {editProject.adapterConfig.headers?.Authorization?.includes('••••') && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    AES-256-GCM 已加密保存
                  </span>
                )}
              </div>
              <input
                type="password"
                value={editForm.authHeader}
                onChange={(e) => setEditForm({ ...editForm, authHeader: e.target.value })}
                placeholder={
                  editProject.adapterConfig.headers?.Authorization?.includes('••••')
                    ? '已使用 AES-256-GCM 加密存储（留空保持不变，输入新 Token 则覆盖）'
                    : '可直接粘贴 Bearer JWT Token，或留空使用 .env 中的 KBA_BEARER_TOKEN / EDP_BEARER_TOKEN'
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditProject(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                保存配置
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* SDK / CI Integration Guide Modal */}
      <Modal
        open={Boolean(guideProject)}
        onClose={() => setGuideProject(null)}
        title={`外部项目接入指引 · ${guideProject?.name ?? ''}`}
        subtitle="通过 @evalmesh/sdk 或标准 Open API，将该项目与衡脉评测中台及 CI 门禁打通"
        maxWidth="max-w-2xl"
      >
        {guideProject && (
          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-1.5 flex items-center justify-between font-semibold text-slate-800">
                <span>1. 使用 @evalmesh/sdk 接入 CI/CD 发布门禁</span>
                <button
                  onClick={() =>
                    copyText(
                      'sdk-snippet',
                      `import { EvalMeshClient } from '@evalmesh/sdk';

const client = new EvalMeshClient({
  baseUrl: 'http://localhost:4100',
  apiKey: '${guideProject.apiKey}',
});

// 在发版流水线中触发评测并等待门禁裁决
const run = await client.assertQualityGate({
  targetVersion: 'v2.4.0-rc1',
  datasetCode: 'ds_cs_rag_gold',
  metricCodes: ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
});
console.log('门禁通过:', run.runNo, run.overallScore);`,
                    )
                  }
                  className="text-indigo-600 hover:underline"
                >
                  复制代码
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
{`import { EvalMeshClient } from '@evalmesh/sdk';

const client = new EvalMeshClient({
  baseUrl: 'http://localhost:4100',
  apiKey: '${guideProject.apiKey}',
});

// 在发版流水线中触发评测并等待门禁裁决（BLOCK 将自动抛出异常阻断发布）
const run = await client.assertQualityGate({
  targetVersion: 'v2.4.0-rc1',
  datasetCode: 'ds_cs_rag_gold',
  metricCodes: ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
});
console.log('门禁通过:', run.runNo, run.overallScore);`}
              </pre>
            </div>

            <div>
              <div className="mb-1.5 font-semibold text-slate-800">
                2. 线上异常/低分样本回流至衡脉评测集 (cURL)
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-200">
{`curl -X POST http://localhost:4100/api/v1/open/telemetry \\
  -H "Content-Type: application/json" \\
  -H "X-EvalMesh-Key: ${guideProject.apiKey}" \\
  -d '{
    "traceId": "tr_prod_20261228_01",
    "version": "${guideProject.baselineVersion}",
    "input": { "query": "订单拆单后运费险怎么理赔？" },
    "output": { "answer": "请联系人工客服处理。" },
    "latencyMs": 920,
    "userFeedback": "thumbs_down"
  }'`}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
