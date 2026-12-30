import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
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
  getProjectTypeLabel,
  type AdapterType,
  type Project,
  type UserAccount,
} from '@evalmesh/shared';
import { api } from '../api/client';
import { canManageProjects } from '../utils/rbac';
import {
  ConfirmDialog,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  ScorePill,
  VerdictBadge,
} from '../components/ui';

const ADAPTER_META: Record<AdapterType, { short: string; desc: string; placeholder: string }> = {
  'http-json': {
    short: 'HTTP / REST API',
    desc: '任意业务/微服务/算法 JSON 接口，支持透传与模板',
    placeholder: 'https://api.your-service.com/v1/evaluate',
  },
  'openai-compatible': {
    short: 'OpenAI 兼容',
    desc: '直连 DeepSeek / 通义千问 / vLLM / Ollama',
    placeholder: 'https://api.deepseek.com/v1/chat/completions',
  },
  'kba-sse': {
    short: 'SSE 流式 Agent',
    desc: '流式问答事件解析（route/answer/citations）',
    placeholder: 'https://demo.zystop.cn/api/chat',
  },
  'edp-metrics-api': {
    short: '数据中台指标',
    desc: '直连标准指标查询契约（totals/coverage）',
    placeholder: 'https://edp.internal/api/v1/metrics/query',
  },
  'webhook-async': {
    short: '异步 Webhook',
    desc: '长耗时任务与异步回调型服务接口',
    placeholder: 'https://worker.internal/hooks/eval',
  },
  'builtin-simulator': {
    short: '内置仿真器',
    desc: '无需外部服务，用于快速演练门禁与对比',
    placeholder: 'simulator://cs-rag/v2/chat',
  },
};

export function ProjectsPage({
  openCreateOnMount,
  currentUser,
  onToast,
}: {
  openCreateOnMount?: boolean;
  currentUser?: UserAccount | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canManage = canManageProjects(currentUser);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allKnownTypes, setAllKnownTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [keyword, setKeyword] = useState('');

  const [createOpen, setCreateOpen] = useState(Boolean(openCreateOnMount));
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customTypeMode, setCustomTypeMode] = useState(false);
  const [customTypeInput, setCustomTypeInput] = useState('');

  const [editProject, setEditProject] = useState<Project | null>(null);
  const [editForm, setEditForm] = useState({
    type: '',
    environment: '',
    baselineVersion: '',
    endpointUrl: '',
    method: 'POST' as 'POST' | 'GET' | 'PUT',
    bodyMode: 'evalmesh-envelope' as 'raw-input' | 'evalmesh-envelope' | 'template',
    requestBodyTemplate: '',
    responseTextPath: '',
    healthCheckUrl: '',
    modelName: '',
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
    type: 'business-api',
    owner: '平台架构组',
    environment: 'prod',
    adapterType: 'http-json' as AdapterType,
    endpointUrl: '',
    simulatorProfile: 'cs-rag' as 'cs-rag' | 'risk-scorer' | 'marketing-llm',
    baselineVersion: 'v1.0.0',
    method: 'POST' as 'POST' | 'GET' | 'PUT',
    bodyMode: 'raw-input' as 'raw-input' | 'evalmesh-envelope' | 'template',
    requestBodyTemplate: '',
    responseTextPath: '',
    healthCheckUrl: '',
    modelName: '',
    authHeader: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const list = await api.listProjects({ type: typeFilter, keyword });
      setProjects(list);
      if (typeFilter === 'all' && !keyword) {
        setAllKnownTypes(Array.from(new Set(list.map((p) => p.type))));
      } else {
        setAllKnownTypes((prev) => Array.from(new Set([...prev, ...list.map((p) => p.type)])));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载项目失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [typeFilter]);

  const filterTypes = useMemo(
    () => Array.from(new Set(allKnownTypes)),
    [allKnownTypes],
  );

  const handleSelectAdapter = (adapter: AdapterType) => {
    setForm((prev) => ({
      ...prev,
      adapterType: adapter,
      endpointUrl:
        adapter === 'builtin-simulator'
          ? 'simulator://cs-rag/v2/chat'
          : prev.endpointUrl.startsWith('simulator://')
            ? ''
            : prev.endpointUrl,
      bodyMode: adapter === 'http-json' ? 'raw-input' : prev.bodyMode,
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedType = customTypeMode ? customTypeInput.trim() : form.type.trim();
    if (!resolvedType) {
      onToast('请选择或填写项目类型', 'error');
      return;
    }

    const headers: Record<string, string> = {};
    if (form.authHeader.trim()) {
      headers.Authorization = form.authHeader.trim().startsWith('Bearer ')
        ? form.authHeader.trim()
        : `Bearer ${form.authHeader.trim()}`;
    }

    const adapterConfig: Record<string, unknown> =
      form.adapterType === 'builtin-simulator'
        ? { simulatorProfile: form.simulatorProfile, timeoutMs: 8000 }
        : {
            timeoutMs: 15000,
            ...(form.adapterType === 'http-json' || form.adapterType === 'webhook-async'
              ? {
                  method: form.method,
                  bodyMode: form.bodyMode,
                  ...(form.bodyMode === 'template' && form.requestBodyTemplate.trim()
                    ? { requestBodyTemplate: form.requestBodyTemplate.trim() }
                    : {}),
                }
              : {}),
            ...(form.responseTextPath.trim()
              ? { responseTextPath: form.responseTextPath.trim() }
              : {}),
            ...(form.healthCheckUrl.trim() ? { healthCheckUrl: form.healthCheckUrl.trim() } : {}),
            ...(form.modelName.trim() ? { modelName: form.modelName.trim() } : {}),
            ...(Object.keys(headers).length > 0 ? { headers } : {}),
          };

    try {
      await api.createProject({
        code: form.code.trim(),
        name: form.name.trim(),
        description: form.description.trim(),
        type: resolvedType,
        owner: form.owner.trim() || '平台架构组',
        environment: form.environment.trim() || 'prod',
        adapterType: form.adapterType,
        endpointUrl: form.endpointUrl.trim(),
        adapterConfig,
        baselineVersion: form.baselineVersion.trim() || 'v1.0.0',
      });
      onToast(`项目「${form.name}」注册成功，已自动签发专属 Open API Key`);
      setCreateOpen(false);
      setCustomTypeMode(false);
      setCustomTypeInput('');
      setAdvancedOpen(false);
      setForm({
        ...form,
        code: '',
        name: '',
        description: '',
        endpointUrl: '',
        authHeader: '',
        responseTextPath: '',
        healthCheckUrl: '',
        requestBodyTemplate: '',
        modelName: '',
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
      type: p.type,
      environment: p.environment,
      baselineVersion: p.baselineVersion,
      endpointUrl: p.endpointUrl,
      method: p.adapterConfig.method ?? 'POST',
      bodyMode: p.adapterConfig.bodyMode ?? 'evalmesh-envelope',
      requestBodyTemplate: p.adapterConfig.requestBodyTemplate ?? '',
      responseTextPath: p.adapterConfig.responseTextPath ?? '',
      healthCheckUrl: p.adapterConfig.healthCheckUrl ?? '',
      modelName: p.adapterConfig.modelName ?? '',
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
      if (
        editProject.adapterType === 'kba-sse' &&
        !nextAuthUrl &&
        editForm.endpointUrl.startsWith('http')
      ) {
        try {
          nextAuthUrl = new URL('/api/auth/login', editForm.endpointUrl).toString();
        } catch {
          // ignore
        }
      }

      await api.updateProject(editProject.id, {
        type: editForm.type.trim() || editProject.type,
        environment: editForm.environment.trim(),
        baselineVersion: editForm.baselineVersion.trim(),
        endpointUrl: editForm.endpointUrl.trim(),
        adapterConfig: {
          ...editProject.adapterConfig,
          method: editForm.method,
          bodyMode: editForm.bodyMode,
          ...(editForm.requestBodyTemplate.trim()
            ? { requestBodyTemplate: editForm.requestBodyTemplate.trim() }
            : {}),
          ...(editForm.responseTextPath.trim()
            ? { responseTextPath: editForm.responseTextPath.trim() }
            : {}),
          ...(editForm.healthCheckUrl.trim()
            ? { healthCheckUrl: editForm.healthCheckUrl.trim() }
            : {}),
          ...(editForm.modelName.trim() ? { modelName: editForm.modelName.trim() } : {}),
          ...(nextAuthUrl ? { authUrl: nextAuthUrl } : {}),
          ...(editForm.authUsername.trim() ? { authUsername: editForm.authUsername.trim() } : {}),
          headers: nextHeaders,
        },
      });
      onToast(`已更新「${editProject.name}」的通用接入配置`);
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
        description="统一纳管 AI 应用、RAG、算法风控、业务微服务 API、数据服务与任意自定义类型项目，提供多协议适配与凭证加密"
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            disabled={!canManage}
            title={canManage ? '注册新接入项目' : '仅平台管理员 (admin) 可注册新项目'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 transition disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            注册新接入项目
          </button>
        }
      />

      {/* Dynamic Filter Bar */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setTypeFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              typeFilter === 'all'
                ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-300/80 shadow-xs'
                : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-50'
            }`}
          >
            全部项目
          </button>
          {filterTypes.map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                typeFilter === t
                  ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-300/80 shadow-xs'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-50'
              }`}
            >
              {getProjectTypeLabel(t)}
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
              className="w-60 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs"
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
          description="支持接入 AI / RAG / 算法 / 业务微服务 API / 数据服务或任意自定义类型项目，保存即签发专属 Open API Key。"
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
                className={`rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition ${
                  isPaused
                    ? 'border-slate-200 opacity-85'
                    : 'border-slate-200/80 hover:border-zinc-200 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                        {p.name}
                      </h3>
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-zinc-100/90 px-2 py-0.5 text-[11px] font-medium text-zinc-900 ring-1 ring-inset ring-zinc-200/80">
                        {getProjectTypeLabel(p.type)}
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
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      {p.code} · 负责人：{p.owner} · 基线版本：{p.baselineVersion}
                    </div>
                  </div>
                  <VerdictBadge verdict={p.stats?.latestVerdict} />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  {p.description || '暂无项目描述'}
                </p>

                {/* Adapter & Endpoint Info */}
                <div className="mt-4 rounded-xl bg-slate-50/80 p-3 text-xs ring-1 ring-slate-200/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <Server className="h-3.5 w-3.5 text-teal-700" />
                      {ADAPTER_TYPE_LABELS[p.adapterType]}
                      {p.adapterConfig.method && p.adapterType === 'http-json' && (
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200/80">
                          {p.adapterConfig.method}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-500">
                      累计 {p.stats?.runCount ?? 0} 次 · 最新分{' '}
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
                        disabled={!canManage}
                        title={canManage ? '复制 API Key' : '非管理员已脱敏保护'}
                        className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {copiedId === p.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleRotateKey(p)}
                        disabled={!canManage}
                        title={canManage ? '重置 Open API Key' : '仅平台管理员 (admin) 可重置密钥'}
                        className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-40"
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => handleToggleStatus(p)}
                      disabled={!canManage}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-45"
                      title={
                        canManage
                          ? isPaused
                            ? '恢复项目接入'
                            : '暂停项目接入'
                          : '仅平台管理员 (admin) 可启停项目'
                      }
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
                      disabled={!canManage}
                      title={canManage ? '编辑接入配置' : '仅平台管理员 (admin) 可编辑项目配置'}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Settings2 className="h-3.5 w-3.5 text-zinc-700" />
                      配置
                    </button>
                    <button
                      onClick={() => handlePing(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      <Radio className="h-3.5 w-3.5 text-emerald-600" />
                      探测
                    </button>
                    <button
                      onClick={() => setGuideProject(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200/90 bg-teal-50/75 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/80 transition"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      SDK / CI
                    </button>
                    <button
                      onClick={() => setDeleteTarget(p)}
                      disabled={!canManage}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition disabled:cursor-not-allowed disabled:opacity-40"
                      title={canManage ? '删除项目' : '仅平台管理员 (admin) 可删除项目'}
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

      {/* Create Project Modal — Minimalist Universal Hub */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="注册新接入项目"
        subtitle="支持任意类型系统（AI / 算法 / 微服务 API / 数据服务 / 自定义），保存即签发专属 Open API Key"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-5 text-xs">
          {/* Basic Identity */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">项目唯一编码 *</label>
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="如 proj_payment_gw"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">项目名称 *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="如 支付清结算核心网关"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
            </div>
          </div>

          {/* Universal Project Type Chips + Custom Input */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="font-medium text-slate-700">项目类型（支持无限自定义）*</label>
              <span className="text-[11px] text-slate-400">可点选预设或自由填写任意业务域</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PROJECT_TYPES.map((t) => {
                const active = !customTypeMode && form.type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setCustomTypeMode(false);
                      setForm({ ...form, type: t });
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                      active
                        ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-300/80 shadow-xs'
                        : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {getProjectTypeLabel(t)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCustomTypeMode(true)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  customTypeMode
                    ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-300/80 shadow-xs'
                    : 'border border-dashed border-slate-300 bg-white text-slate-600 hover:border-zinc-400 hover:text-zinc-700'
                }`}
              >
                + 自定义类型
              </button>
            </div>
            {customTypeMode && (
              <input
                required
                autoFocus
                value={customTypeInput}
                onChange={(e) => setCustomTypeInput(e.target.value)}
                placeholder="输入任意项目类型，如 支付网关 / 多模态视觉 / 推荐召回 / IoT 边缘推理"
                className="mt-2.5 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-xs"
              />
            )}
          </div>

          {/* Visual Adapter Picker (2x3) */}
          <div>
            <label className="mb-2 block font-medium text-slate-700">接入协议适配器</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ADAPTER_TYPES.map((t) => {
                const active = form.adapterType === t;
                const meta = ADAPTER_META[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSelectAdapter(t)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-teal-600/60 bg-zinc-50/90 ring-1 ring-teal-600/15'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-semibold ${
                        active ? 'text-zinc-950' : 'text-slate-800'
                      }`}
                    >
                      {meta.short}
                    </div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-500">
                      {meta.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Endpoint URL & Meta */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block font-medium text-slate-700">
                目标服务 Endpoint URL *
              </label>
              <input
                required
                value={form.endpointUrl}
                onChange={(e) => setForm({ ...form, endpointUrl: e.target.value })}
                placeholder={ADAPTER_META[form.adapterType].placeholder}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">基线版本</label>
              <input
                value={form.baselineVersion}
                onChange={(e) => setForm({ ...form, baselineVersion: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
            </div>
          </div>

          {form.adapterType === 'builtin-simulator' && (
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">仿真器场景模板</label>
              <select
                value={form.simulatorProfile}
                onChange={(e) =>
                  setForm({
                    ...form,
                    simulatorProfile: e.target.value as 'cs-rag' | 'risk-scorer' | 'marketing-llm',
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <option value="cs-rag">智能客服 RAG 问答</option>
                <option value="risk-scorer">信贷风控结构化决策</option>
                <option value="marketing-llm">电商营销文案生成</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">负责人 / 团队</label>
              <input
                value={form.owner}
                onChange={(e) => setForm({ ...form, owner: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">运行环境标签</label>
              <input
                value={form.environment}
                onChange={(e) => setForm({ ...form, environment: e.target.value })}
                placeholder="prod / staging / aliyun"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
            </div>
          </div>

          {/* Collapsible Advanced Connection & Auth */}
          {form.adapterType !== 'builtin-simulator' && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 overflow-hidden">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100/70 transition"
              >
                <span>高级连接与鉴权配置（HTTP 方法 / 透传模式 / 鉴权 Token / 探活 URL）</span>
                {advancedOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>
              {advancedOpen && (
                <div className="space-y-3 border-t border-slate-200/70 bg-white p-4">
                  {(form.adapterType === 'http-json' || form.adapterType === 'webhook-async') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">HTTP 方法</label>
                        <select
                          value={form.method}
                          onChange={(e) =>
                            setForm({ ...form, method: e.target.value as 'POST' | 'GET' | 'PUT' })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
                        >
                          <option value="POST">POST</option>
                          <option value="GET">GET (Query 传参)</option>
                          <option value="PUT">PUT</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">请求体模式</label>
                        <select
                          value={form.bodyMode}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              bodyMode: e.target.value as 'raw-input' | 'evalmesh-envelope' | 'template',
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                        >
                          <option value="raw-input">直接透传用例 input JSON（零改造直连）</option>
                          <option value="evalmesh-envelope">EvalMesh 标准信封包</option>
                          <option value="template">自定义 JSON 模板</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {form.bodyMode === 'template' &&
                    (form.adapterType === 'http-json' || form.adapterType === 'webhook-async') && (
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">
                          自定义请求体模板（支持 {'{{input.xxx}}'} / {'{{version}}'} / {'{{caseId}}'}）
                        </label>
                        <textarea
                          rows={2}
                          value={form.requestBodyTemplate}
                          onChange={(e) => setForm({ ...form, requestBodyTemplate: e.target.value })}
                          placeholder='{"query":"{{input.query}}","ver":"{{version}}"}'
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                    )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">
                        响应文本提取路径（可选）
                      </label>
                      <input
                        value={form.responseTextPath}
                        onChange={(e) => setForm({ ...form, responseTextPath: e.target.value })}
                        placeholder="如 data.result.answer"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">
                        自定义健康探测 URL（可选）
                      </label>
                      <input
                        value={form.healthCheckUrl}
                        onChange={(e) => setForm({ ...form, healthCheckUrl: e.target.value })}
                        placeholder="如 https://api.example.com/healthz"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">
                        Authorization Bearer Token（AES 加密）
                      </label>
                      <input
                        type="password"
                        value={form.authHeader}
                        onChange={(e) => setForm({ ...form, authHeader: e.target.value })}
                        placeholder="留空则不发送鉴权头"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
                      />
                    </div>
                    {form.adapterType === 'openai-compatible' && (
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">默认模型名</label>
                        <input
                          value={form.modelName}
                          onChange={(e) => setForm({ ...form, modelName: e.target.value })}
                          placeholder="如 deepseek-chat / qwen-plus"
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block font-medium text-slate-700">项目说明</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="简述该项目的业务职责、输入输出契约或与数据中台的关联..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-5 py-2 font-semibold text-white shadow-sm hover:bg-teal-800"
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
        subtitle="支持修改任意项目类型、远程 Endpoint、HTTP 传参模式、探测地址与加密鉴权 Token"
        maxWidth="max-w-xl"
      >
        {editProject && (
          <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">项目类型（可自定义）</label>
                <input
                  required
                  value={editForm.type}
                  onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">运行环境标签</label>
                <input
                  required
                  value={editForm.environment}
                  onChange={(e) => setEditForm({ ...editForm, environment: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">基线版本</label>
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
                      // ignore
                    }
                  }
                  setEditForm({ ...editForm, endpointUrl: url, authUrl: derivedAuth });
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>

            {(editProject.adapterType === 'http-json' ||
              editProject.adapterType === 'webhook-async') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">HTTP 方法</label>
                  <select
                    value={editForm.method}
                    onChange={(e) =>
                      setEditForm({ ...editForm, method: e.target.value as 'POST' | 'GET' | 'PUT' })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  >
                    <option value="POST">POST</option>
                    <option value="GET">GET</option>
                    <option value="PUT">PUT</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">请求体模式</label>
                  <select
                    value={editForm.bodyMode}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        bodyMode: e.target.value as 'raw-input' | 'evalmesh-envelope' | 'template',
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="raw-input">透传原始 input JSON</option>
                    <option value="evalmesh-envelope">EvalMesh 标准信封</option>
                    <option value="template">自定义模板</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">响应提取路径</label>
                <input
                  value={editForm.responseTextPath}
                  onChange={(e) => setEditForm({ ...editForm, responseTextPath: e.target.value })}
                  placeholder="如 data.answer"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">健康探测 URL</label>
                <input
                  value={editForm.healthCheckUrl}
                  onChange={(e) => setEditForm({ ...editForm, healthCheckUrl: e.target.value })}
                  placeholder="如 https://host/healthz"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
            </div>

            {editProject.adapterType === 'kba-sse' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">KBA 登录接口</label>
                  <input
                    value={editForm.authUrl}
                    onChange={(e) => setEditForm({ ...editForm, authUrl: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">登录用户名</label>
                  <input
                    value={editForm.authUsername}
                    onChange={(e) => setEditForm({ ...editForm, authUsername: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="font-medium text-slate-700">
                  Authorization Bearer Token（留空保持不变）
                </label>
                {editProject.adapterConfig.headers?.Authorization?.includes('••••') && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    AES-256-GCM 已加密
                  </span>
                )}
              </div>
              <input
                type="password"
                value={editForm.authHeader}
                onChange={(e) => setEditForm({ ...editForm, authHeader: e.target.value })}
                placeholder="输入新 Token 可覆盖原有加密凭证"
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
                className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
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
        subtitle="通过 @evalmesh/sdk 或标准 Open API，将任意项目与衡脉评测中枢及 CI 门禁打通"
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

const run = await client.assertQualityGate({
  targetVersion: 'v2.4.0-rc1',
  datasetCode: 'ds_cs_rag_gold',
  metricCodes: ['field_assertions', 'latency_sla'],
});
console.log('门禁通过:', run.runNo, run.overallScore);`,
                    )
                  }
                  className="text-zinc-700 hover:underline"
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

// BLOCK 将自动抛出异常阻断发布流水线
const run = await client.assertQualityGate({
  targetVersion: 'v2.4.0-rc1',
  datasetCode: 'ds_cs_rag_gold',
  metricCodes: ['field_assertions', 'latency_sla'],
});
console.log('门禁通过:', run.runNo, run.overallScore);`}
              </pre>
            </div>

            <div>
              <div className="mb-1.5 font-semibold text-slate-800">
                2. 线上异常样本回流至衡脉评测集 (cURL)
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-200">
{`curl -X POST http://localhost:4100/api/v1/open/telemetry \\
  -H "Content-Type: application/json" \\
  -H "X-EvalMesh-Key: ${guideProject.apiKey}" \\
  -d '{
    "traceId": "tr_prod_20261230_01",
    "version": "${guideProject.baselineVersion}",
    "input": { "orderId": "ORD-1001" },
    "output": { "status": "TIMEOUT" },
    "latencyMs": 3120,
    "userFeedback": "error"
  }'`}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
