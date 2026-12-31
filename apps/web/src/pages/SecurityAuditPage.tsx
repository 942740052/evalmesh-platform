import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Download,
  ExternalLink,
  FileJson2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  USER_ROLES,
  USER_ROLE_LABELS,
  type AuditLogEntry,
  type UserAccount,
  type UserRole,
} from '@evalmesh/shared';
import { api, setStoredAuthToken } from '../api/client';
import { canManageUsers, canReadAudit } from '../utils/rbac';
import { EmptyState, Modal, PageHeader, formatTime } from '../components/ui';

const ROLE_MATRIX: Array<{ capability: string; admin: boolean; engineer: boolean; qa: boolean; data_eng: boolean }> = [
  { capability: '注册 / 编辑 / 删除接入项目 & 重置 Open API Key', admin: true, engineer: false, qa: false, data_eng: false },
  { capability: '维护评测数据集 / 批量导入 / 编辑用例 / 数据中台同步', admin: true, engineer: false, qa: true, data_eng: true },
  { capability: '配置指标算子与质量门禁规则（新增 / 编辑 / 删除）', admin: true, engineer: false, qa: true, data_eng: false },
  { capability: '发起 / 重跑 / 取消评测任务 & 多版本回归对比', admin: true, engineer: true, qa: true, data_eng: false },
  { capability: '删除历史评测记录', admin: true, engineer: false, qa: true, data_eng: false },
  { capability: '管理数据中台上下游通道 / 重推 Outbox', admin: true, engineer: false, qa: false, data_eng: true },
  { capability: '管理定时巡检计划与飞书/钉钉告警通道', admin: true, engineer: false, qa: true, data_eng: false },
  { capability: '新建/停用成员账号、查看审计日志与导出平台备份', admin: true, engineer: false, qa: false, data_eng: false },
];

export function SecurityAuditPage({
  currentUser,
  onUserChanged,
  onToast,
}: {
  currentUser: UserAccount | null;
  onUserChanged: (user: UserAccount) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [subTab, setSubTab] = useState<'rbac' | 'audit' | 'runtime'>('rbac');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [roleFilter, setRoleFilter] = useState('all');
  const [runtime, setRuntime] = useState<{
    version: string;
    dbDriver: string;
    requireAuth: boolean;
    seedDemo: boolean;
    evalConcurrency: number;
    schedulerEnabled: boolean;
    secretEncryption: string;
    llmJudgeMode: string;
    llmJudgeModel: string;
    nodeVersion: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [uForm, setUForm] = useState({
    username: '',
    displayName: '',
    password: 'EvalMesh@2026',
    role: 'engineer' as UserRole,
    department: '算法工程组',
  });

  const isAdmin = canManageUsers(currentUser);
  const canAudit = canReadAudit(currentUser);

  const loadAll = async () => {
    try {
      const [u, l, rt] = await Promise.all([
        api.listUsers().catch(() => [] as UserAccount[]),
        canAudit ? api.listAuditLogs(roleFilter) : Promise.resolve([] as AuditLogEntry[]),
        api.getRuntimeConfig(),
      ]);
      setUsers(u);
      setLogs(l);
      setRuntime(rt);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载权限与审计信息失败', 'error');
    }
  };

  useEffect(() => {
    void loadAll();
  }, [roleFilter, currentUser?.role]);

  const handleQuickSwitch = async (username: string) => {
    try {
      const session = await api.login(username, 'EvalMesh@2026');
      setStoredAuthToken(session.token);
      onUserChanged(session.user);
      onToast(`已切换身份为：${session.user.displayName} (${USER_ROLE_LABELS[session.user.role]})`);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '切换身份失败', 'error');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createUser(uForm);
      onToast(`账号「${uForm.displayName}」创建成功`);
      setCreateOpen(false);
      setUForm({
        username: '',
        displayName: '',
        password: 'EvalMesh@2026',
        role: 'engineer',
        department: '算法工程组',
      });
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建账号失败（需管理员权限）', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword(pwdForm.currentPassword, pwdForm.newPassword);
      onToast('登录密码已安全更新');
      setPwdOpen(false);
      setPwdForm({ currentPassword: '', newPassword: '' });
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '修改密码失败', 'error');
    }
  };

  const handleUpdateUser = async (
    target: UserAccount,
    patch: { role?: UserRole; status?: 'ACTIVE' | 'DISABLED' },
  ) => {
    try {
      await api.updateUser(target.id, patch);
      onToast(`已更新账号「${target.displayName}」的权限配置`);
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新账号失败', 'error');
    }
  };

  const handleExportBackup = async () => {
    try {
      const backup = await api.exportPlatformBackup();
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evalmesh-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(
        `已导出脱敏配置备份（项目 ${backup.counts.projects} · 数据集 ${backup.counts.datasets} · 用例 ${backup.counts.datasetCases}）`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出备份失败（需管理员权限）', 'error');
    }
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const result = await api.restorePlatformBackup(parsed);
      const r = result.restored;
      const totalImported = Object.values(r).reduce((acc, n) => acc + Number(n || 0), 0);
      onToast(
        `配置恢复完成：新增 ${totalImported} 项（项目 +${r.projects ?? 0} · 数据集 +${r.datasets ?? 0} · 用例 +${r.datasetCases ?? 0} · 指标 +${r.metrics ?? 0}），跳过已存在 ${result.skippedExisting} 项`,
      );
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? `导入恢复失败：${err.message}` : '导入恢复失败', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="RBAC 权限治理与操作审计"
        description="企业级多角色权限隔离（支持一键切换体验 403 越权拦截）、全链路变更审计追踪及生产环境运行配置"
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
              onClick={() => setPwdOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-200/80"
            >
              <KeyRound className="h-3.5 w-3.5" />
              修改密码
            </button>
            <button
              onClick={() => setCreateOpen(true)}
              disabled={!isAdmin}
              title={isAdmin ? '新增团队成员账号' : '仅平台管理员 (admin) 可新建账号'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <UserPlus className="h-4 w-4" />
              新增成员账号
            </button>
          </>
        }
      />

      {/* Sub-tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'rbac', label: `角色账号与权限矩阵 (${users.length})` },
          { id: 'audit', label: `全链路操作审计日志 (${logs.length})` },
          { id: 'runtime', label: '生产运行环境与裁判配置' },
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

      {/* Tab 1: Users & RBAC Matrix */}
      {subTab === 'rbac' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {users.map((u) => {
              const isCurrent = currentUser?.username === u.username;
              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border p-4 text-xs transition ${
                    isCurrent
                      ? 'border-teal-600/60 bg-zinc-50/80 ring-1 ring-teal-600/15'
                      : 'border-slate-200/80 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{u.displayName}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        @{u.username} · {u.department}
                      </div>
                    </div>
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-800 ring-1 ring-teal-200/70">
                      {USER_ROLE_LABELS[u.role]}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    {isCurrent ? (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-zinc-900">
                        <CheckCircle2 className="h-3.5 w-3.5" /> 当前活跃身份
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => handleQuickSwitch(u.username)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-900 hover:bg-zinc-200/80"
                        >
                          <KeyRound className="h-3 w-3" />
                          切换
                        </button>
                        {currentUser?.role === 'admin' && (
                          <>
                            <select
                              value={u.role}
                              onChange={(e) =>
                                handleUpdateUser(u, { role: e.target.value as UserRole })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                              title="调整角色"
                            >
                              {USER_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {USER_ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() =>
                                handleUpdateUser(u, {
                                  status: u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                                })
                              }
                              className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                                u.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100'
                              }`}
                            >
                              {u.status === 'ACTIVE' ? '启用中' : '已停用'}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    <span className="whitespace-nowrap text-[10px] text-slate-400">
                      默认密码 EvalMesh@2026
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-semibold text-slate-900">
              <Users className="h-4 w-4 text-zinc-700" />
              RBAC 角色权限矩阵
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">中台核心能力域</th>
                    <th className="px-4 py-3 text-center font-medium">平台管理员 (admin)</th>
                    <th className="px-4 py-3 text-center font-medium">算法工程师 (engineer)</th>
                    <th className="px-4 py-3 text-center font-medium">质量负责人 (qa)</th>
                    <th className="px-4 py-3 text-center font-medium">数据中台工程师 (data_eng)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ROLE_MATRIX.map((row) => (
                    <tr key={row.capability} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-800">{row.capability}</td>
                      {[row.admin, row.engineer, row.qa, row.data_eng].map((ok, idx) => (
                        <td key={idx} className="px-4 py-3 text-center">
                          {ok ? (
                            <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              允许
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-400">
                              受限 (403)
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Audit Logs */}
      {subTab === 'audit' && (
        !canAudit ? (
          <EmptyState
            icon={ShieldCheck}
            title="全链路审计日志仅限平台管理员查看"
            description="后端已实施严格 RBAC 拦截（403 FORBIDDEN）。如需查看全员操作审计轨迹，请切换回平台管理员 (admin) 身份。"
          />
        ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value="all">全部角色操作</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {USER_ROLE_LABELS[r]} ({r})
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">操作时间</th>
                    <th className="px-4 py-3 font-medium">操作人 / 角色</th>
                    <th className="px-4 py-3 font-medium">动作</th>
                    <th className="px-4 py-3 font-medium">摘要</th>
                    <th className="px-4 py-3 font-medium">追踪 Request ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 tabular-nums text-slate-500">
                        {formatTime(l.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-slate-900">
                          {l.actorUsername}
                        </span>
                        <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-900">
                          {l.actorRole}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-zinc-900">
                        {l.action}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{l.summary}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                        {l.requestId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )
      )}

      {/* Tab 3: Runtime Config */}
      {subTab === 'runtime' && (
        <div className="space-y-6 text-xs">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Cpu className="h-4 w-4 text-zinc-700" />
                当前服务运行态配置
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  disabled={!isAdmin || restoring}
                  title={isAdmin ? '事务性幂等导入历史备份 JSON（跳过已存在记录）' : '仅平台管理员 (admin) 可恢复备份'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100/80 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {restoring ? '正在恢复...' : '导入配置备份'}
                </button>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={!isAdmin}
                  title={isAdmin ? '导出脱敏配置 JSON 备份' : '仅平台管理员 (admin) 可导出全平台备份'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-900 hover:bg-zinc-200/80 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出平台配置备份 (JSON)
                </button>
              </div>
            </div>
            {runtime && (
              <div className="space-y-2.5">
                {[
                  ['平台版本', `EvalMesh v${runtime.version}`],
                  ['持久化引擎', `${runtime.dbDriver}（已提供 PostgreSQL 生产 DDL 迁移）`],
                  ['凭证加密存储', runtime.secretEncryption],
                  ['评测有界并发度', `${runtime.evalConcurrency} worker(s)`],
                  ['后台自动巡检', runtime.schedulerEnabled ? '已启用 (EVALMESH_ENABLE_SCHEDULER=true)' : '按需触发（防刷额度默认关闭）'],
                  ['演示数据初始化', runtime.seedDemo ? '开启 (EVALMESH_SEED_DEMO=true)' : '纯净生产模式 (EVALMESH_SEED_DEMO=false)'],
                  ['裁判大模型模式', runtime.llmJudgeMode === 'EXTERNAL_LLM' ? '已直连外部裁判大模型' : '本地多维 Rubric 智能仿真裁判'],
                  ['默认裁判模型', runtime.llmJudgeModel],
                  ['强制登录校验', runtime.requireAuth ? '已开启 (EVALMESH_REQUIRE_AUTH=true)' : '本地演示模式（支持无缝切换角色）'],
                  ['Node.js 运行时', runtime.nodeVersion],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5"
                  >
                    <span className="text-slate-500">{k}</span>
                    <span className="font-mono font-semibold text-slate-900">{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ClipboardList className="h-4 w-4 text-emerald-600" />
              生产环境接入真实大模型裁判 & PostgreSQL 配置参考 (.env)
            </div>
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 pb-5 font-mono text-[11px] leading-relaxed text-emerald-200">
{`# 1. 开启强认证、纯净生产库与 AES-256-GCM 独立加密密钥
EVALMESH_REQUIRE_AUTH=true
EVALMESH_SEED_DEMO=false
EVALMESH_BLOCK_PRIVATE_URLS=true
EVALMESH_JWT_SECRET=replace-with-your-32byte-secret
EVALMESH_SECRET_KEY=replace-with-another-32byte-secret
EVALMESH_ADMIN_PASSWORD=your-strong-admin-password
CORS_ORIGIN=https://eval.your-domain.com

# 2. 评测并发度与后台定时巡检开关
EVALMESH_CONCURRENCY=4
EVALMESH_ENABLE_SCHEDULER=false

# 3. 直连外部裁判大模型（支持 OpenAI / DeepSeek / 通义千问兼容接口）
EVALMESH_JUDGE_BASE_URL=https://api.deepseek.com/v1/chat/completions
EVALMESH_JUDGE_API_KEY=sk-xxxxxxxxxxxxxxxxxxxx
EVALMESH_JUDGE_MODEL=deepseek-chat`}
            </pre>
          </div>
        </div>

        {/* Production Observability & OpenAPI Integration Endpoints */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Activity className="h-4 w-4 text-teal-700" />
            生产可观测性与 OpenAPI 标准契约端点
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              {
                title: 'OpenAPI 3.0.3 规范',
                path: '/api/v1/openapi.json',
                desc: '可直接导入 Postman / Apifox / Swagger 自动生成外部系统客户端',
                icon: FileJson2,
              },
              {
                title: '生产就绪探针 (Readiness)',
                path: '/api/v1/ready',
                desc: '校验 SQLite 实时读写、活跃任务数与 RSS 内存，适配 K8s / Nginx 健康检查',
                icon: ShieldCheck,
              },
              {
                title: 'Prometheus 监控指标',
                path: '/api/v1/metrics/prometheus',
                desc: '输出项目/评测集/任务通过率与 Outbox 投递计数，支持独立 Scrape Token',
                icon: Activity,
              },
            ].map((ep) => {
              const Icon = ep.icon;
              return (
                <a
                  key={ep.path}
                  href={`.${ep.path}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-teal-300 hover:bg-teal-50/40"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <Icon className="h-3.5 w-3.5 text-teal-700" />
                        {ep.title}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400 transition group-hover:text-teal-700" />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{ep.desc}</p>
                  </div>
                  <div className="mt-2.5 font-mono text-[11px] font-medium text-teal-800">
                    GET {ep.path}
                  </div>
                </a>
              );
            })}
          </div>
        </div>
        </div>
      )}

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新增中台成员账号"
        subtitle="仅平台管理员 (admin) 角色可执行此操作，非管理员提交将触发真实 403 RBAC 拦截"
      >
        <form onSubmit={handleCreateUser} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">登录用户名 *</label>
              <input
                required
                value={uForm.username}
                onChange={(e) => setUForm({ ...uForm, username: e.target.value })}
                placeholder="如 zhangsan"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">显示姓名 *</label>
              <input
                required
                value={uForm.displayName}
                onChange={(e) => setUForm({ ...uForm, displayName: e.target.value })}
                placeholder="如 张三 · 算法研发"
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">分配角色</label>
              <select
                value={uForm.role}
                onChange={(e) => setUForm({ ...uForm, role: e.target.value as UserRole })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {USER_ROLE_LABELS[r]} ({r})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">所属部门</label>
              <input
                value={uForm.department}
                onChange={(e) => setUForm({ ...uForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">初始密码 *</label>
            <input
              required
              type="password"
              value={uForm.password}
              onChange={(e) => setUForm({ ...uForm, password: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              确认创建
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title={`修改登录密码 · ${currentUser?.displayName ?? ''}`}
        subtitle="新密码将使用 scrypt 加盐哈希存储，并写入全链路操作审计日志"
      >
        <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">当前原密码 *</label>
            <input
              required
              type="password"
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">新密码（至少 6 位）*</label>
            <input
              required
              minLength={6}
              type="password"
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPwdOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white"
            >
              确认修改
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
