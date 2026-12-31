import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Database,
  FolderGit2,
  Gauge,
  GitCompareArrows,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  PlayCircle,
  Search,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { USER_ROLE_LABELS, type AuthSession, type UserAccount } from '@evalmesh/shared';
import { api, getStoredAuthToken, setStoredAuthToken } from './api/client';
import { ROLE_SUMMARY, canExecuteRuns } from './utils/rbac';
import { CommandPalette } from './components/CommandPalette';
import { LoginWall } from './components/LoginWall';
import { OverviewPage } from './pages/OverviewPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { MetricsPage } from './pages/MetricsPage';
import { RunsPage } from './pages/RunsPage';
import { ComparePage } from './pages/ComparePage';
import { DataMeshPage } from './pages/DataMeshPage';
import { GovernancePage } from './pages/GovernancePage';
import { SecurityAuditPage } from './pages/SecurityAuditPage';

type NavKey =
  | 'overview'
  | 'projects'
  | 'datasets'
  | 'metrics'
  | 'runs'
  | 'compare'
  | 'datamesh'
  | 'governance'
  | 'security';

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'overview', label: '总览驾驶舱', sub: 'Overview', icon: LayoutDashboard },
  { key: 'projects', label: '接入项目管理', sub: 'Projects', icon: FolderGit2 },
  { key: 'datasets', label: '评测集与同步', sub: 'Datasets', icon: Database },
  { key: 'metrics', label: '指标与门禁', sub: 'Metrics & Gates', icon: Gauge },
  { key: 'runs', label: '评测执行中心', sub: 'Evaluation Runs', icon: PlayCircle },
  { key: 'compare', label: '多版本对比', sub: 'Regression A/B', icon: GitCompareArrows },
  { key: 'datamesh', label: '数据中台互联', sub: 'Data Mesh Hub', icon: Share2 },
  { key: 'governance', label: '巡检与告警', sub: 'Schedules & Alerts', icon: BellRing },
  { key: 'security', label: '权限与审计', sub: 'RBAC & Audit', icon: ShieldCheck },
];

const VALID_NAV_KEYS = new Set<NavKey>(NAV_ITEMS.map((i) => i.key));

function readNavKeyFromHash(): NavKey {
  if (typeof window === 'undefined') return 'overview';
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0] as NavKey;
  return VALID_NAV_KEYS.has(raw) ? raw : 'overview';
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavKey>(readNavKeyFromHash);
  const [navPayload, setNavPayload] = useState<Record<string, string> | undefined>(undefined);
  const [navNonce, setNavNonce] = useState(0);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [requireAuth, setRequireAuth] = useState(false);
  const [seedDemo, setSeedDemo] = useState(true);
  const [loggedOut, setLoggedOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      try {
        const status = await api.getAuthStatus();
        if (!active) return;
        setRequireAuth(status.requireAuth);
        setSeedDemo(status.seedDemo);

        if (status.requireAuth && !getStoredAuthToken()) {
          setCurrentUser(null);
          setLoggedOut(true);
          return;
        }
        const me = await api.getMe();
        if (!active) return;
        setCurrentUser(me.user);
        setLoggedOut(false);
      } catch {
        if (!active) return;
        setCurrentUser(null);
        setLoggedOut(true);
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void initAuth();

    const onUnauthorized = () => {
      setCurrentUser(null);
      setLoggedOut(true);
    };
    window.addEventListener('evalmesh:unauthorized', onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('evalmesh:unauthorized', onUnauthorized);
    };
  }, []);

  // Sync browser Back/Forward & hash deep-links
  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(readNavKeyFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3800);
  };

  const handleLogout = () => {
    setStoredAuthToken(null);
    setCurrentUser(null);
    setLoggedOut(true);
    showToast('已安全退出登录');
  };

  const handleLoginSuccess = (session: AuthSession) => {
    setCurrentUser(session.user);
    setLoggedOut(false);
    showToast(`欢迎回来，${session.user.displayName} (${USER_ROLE_LABELS[session.user.role]})`);
  };

  const handleNavigate = (tab: string, payload?: Record<string, string>) => {
    const nextTab: NavKey = VALID_NAV_KEYS.has(tab as NavKey) ? (tab as NavKey) : 'overview';
    setActiveTab(nextTab);
    setNavPayload(payload);
    setNavNonce((n) => n + 1);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined' && window.location.hash !== `#${nextTab}`) {
      window.location.hash = `#${nextTab}`;
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-xs text-slate-500">
        正在初始化 EvalMesh-衡脉评测中台 v3.5...
      </div>
    );
  }

  if (loggedOut || (requireAuth && !currentUser)) {
    return <LoginWall seedDemo={seedDemo} onLoginSuccess={handleLoginSuccess} />;
  }

  const activeNav = NAV_ITEMS.find((i) => i.key === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <>
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/75">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white shadow-xs">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-slate-900">EvalMesh</span>
              <span className="rounded bg-teal-50 px-1.5 py-0 font-mono text-[10px] font-medium text-teal-700">
                v3.5
              </span>
            </div>
            <div className="text-[11px] text-slate-500">衡脉评测中台</div>
          </div>
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => handleNavigate(item.key)}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition ${
                active
                  ? 'bg-teal-50/80 text-teal-950 ring-1 ring-teal-200/60'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-teal-700" />
              )}
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <div
                  className={`truncate text-xs leading-tight ${
                    active ? 'font-semibold text-teal-950' : 'font-medium'
                  }`}
                >
                  {item.label}
                </div>
                <div className={`truncate text-[10px] ${active ? 'text-teal-700/80' : 'text-slate-400'}`}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200/75 p-3 space-y-2">
        {currentUser && (
          <div className="rounded-xl bg-slate-50/90 px-3 py-2.5 ring-1 ring-slate-200/75">
            <button
              onClick={() => handleNavigate('security')}
              className="w-full text-left hover:opacity-80 transition"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-semibold text-slate-900">
                  {currentUser.displayName}
                </span>
                <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-700 ring-1 ring-teal-200/70">
                  {USER_ROLE_LABELS[currentUser.role]}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">权限治理、备份与审计</div>
            </button>
            <button
              onClick={handleLogout}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200/80 bg-white py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
            >
              <LogOut className="h-3 w-3" />
              退出登录
            </button>
          </div>
        )}
        <div className="rounded-xl bg-slate-50/90 px-3 py-2 ring-1 ring-slate-200/75">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            通用评测与数据中枢运行中
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
            多协议接入 · 通用算子 · 双向闭环
          </p>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Desktop Harmonious Light Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex h-screen w-60 shrink-0 flex-col border-r border-slate-200/80 bg-white text-slate-700">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-slate-950/30 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="flex h-full w-64 flex-col border-r border-slate-200 bg-white text-slate-700 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Global Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/75 bg-white/85 px-4 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 truncate">
              <span className="hidden text-xs font-medium text-slate-400 sm:inline">EvalMesh</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="truncate text-sm font-semibold text-slate-900">{activeNav.label}</span>
              <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 md:inline">
                {activeNav.sub}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-500 hover:border-teal-300 hover:bg-white hover:text-slate-800 transition"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">快捷搜索...</span>
              <kbd className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 ring-1 ring-slate-200/90 sm:inline">
                Ctrl K
              </kbd>
            </button>
            <button
              onClick={() => handleNavigate('runs', { action: 'new' })}
              disabled={!canExecuteRuns(currentUser)}
              title={
                canExecuteRuns(currentUser)
                  ? '快速发起评测任务'
                  : '当前角色无评测执行权限（仅管理员 / 算法 / QA 可发起评测）'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200/90 bg-teal-50/80 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/80 transition disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-3 w-3 text-teal-700" />
              <span className="hidden sm:inline">发起评测</span>
            </button>
            {currentUser && (
              <button
                onClick={() => handleNavigate('security')}
                className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 transition"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {currentUser.displayName}
              </button>
            )}
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-x-hidden">
          {currentUser && currentUser.role !== 'admin' && (
            <div className="border-b border-amber-200/70 bg-amber-50/60 px-4 py-2 text-[11px] text-amber-900 lg:px-8">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="font-semibold">
                    RBAC 角色受限视图 · {USER_ROLE_LABELS[currentUser.role]} ({currentUser.role})
                  </strong>
                  ：{ROLE_SUMMARY[currentUser.role]}
                </span>
                <button
                  onClick={() => handleNavigate('security')}
                  className="shrink-0 font-medium text-teal-800 underline-offset-2 hover:underline"
                >
                  切换角色 / 查看权限矩阵 →
                </button>
              </div>
            </div>
          )}
          <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
            {activeTab === 'overview' && <OverviewPage onNavigate={handleNavigate} />}
            {activeTab === 'projects' && (
              <ProjectsPage
                key={`projects-${navPayload?.action === 'create' ? navNonce : 'list'}`}
                openCreateOnMount={navPayload?.action === 'create'}
                currentUser={currentUser}
                onToast={showToast}
              />
            )}
            {activeTab === 'datasets' && (
              <DatasetsPage
                currentUser={currentUser}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            )}
            {activeTab === 'metrics' && (
              <MetricsPage currentUser={currentUser} onToast={showToast} />
            )}
            {activeTab === 'runs' && (
              <RunsPage
                key={`${navPayload?.runId ?? ''}-${navPayload?.datasetId ?? ''}-${navPayload?.action === 'new' ? navNonce : 'list'}`}
                initialRunId={navPayload?.runId}
                initialDatasetId={navPayload?.datasetId}
                openNewOnMount={navPayload?.action === 'new'}
                currentUser={currentUser}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            )}
            {activeTab === 'compare' && <ComparePage onToast={showToast} />}
            {activeTab === 'datamesh' && (
              <DataMeshPage currentUser={currentUser} onToast={showToast} />
            )}
            {activeTab === 'governance' && (
              <GovernancePage currentUser={currentUser} onToast={showToast} />
            )}
            {activeTab === 'security' && (
              <SecurityAuditPage
                currentUser={currentUser}
                onUserChanged={setCurrentUser}
                onToast={showToast}
              />
            )}
          </div>
        </main>
      </div>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={handleNavigate}
      />

      {/* Airy Frosted Light Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)] backdrop-blur-md transition ${
            toast.tone === 'error'
              ? 'border border-rose-200 bg-rose-50/95 text-rose-800'
              : 'border border-slate-200/90 bg-white/95 text-slate-800'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
          )}
          <span className="leading-relaxed">{toast.msg}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-1 shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
export default App;
