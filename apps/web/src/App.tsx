import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Database,
  FolderGit2,
  Gauge,
  GitCompareArrows,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  PlayCircle,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { USER_ROLE_LABELS, type AuthSession, type UserAccount } from '@evalmesh/shared';
import { api, getStoredAuthToken, setStoredAuthToken } from './api/client';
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

export function App() {
  const [activeTab, setActiveTab] = useState<NavKey>('overview');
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
    setActiveTab(tab as NavKey);
    setNavPayload(payload);
    setNavNonce((n) => n + 1);
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs text-slate-300">
        正在初始化 EvalMesh-衡脉评测中台 v3.1...
      </div>
    );
  }

  if (loggedOut || (requireAuth && !currentUser)) {
    return <LoginWall seedDemo={seedDemo} onLoginSuccess={handleLoginSuccess} />;
  }

  const activeNav = NAV_ITEMS.find((i) => i.key === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <>
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-sky-500 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">EvalMesh</div>
            <div className="text-[11px] font-medium text-indigo-300">衡脉评测中台 v3.1</div>
          </div>
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => handleNavigate(item.key)}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
              <div>
                <div className="text-xs font-semibold leading-tight">{item.label}</div>
                <div className={`text-[10px] ${active ? 'text-indigo-200' : 'text-slate-500'}`}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-3.5 space-y-2.5">
        {currentUser && (
          <div className="rounded-xl bg-slate-900/90 px-3 py-2 ring-1 ring-slate-800">
            <button
              onClick={() => handleNavigate('security')}
              className="w-full text-left hover:opacity-90 transition"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="truncate font-semibold text-slate-100">
                  {currentUser.displayName}
                </span>
                <span className="shrink-0 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                  {USER_ROLE_LABELS[currentUser.role]}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">点击管理 RBAC、备份与审计</div>
            </button>
            <button
              onClick={handleLogout}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800/80 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              <LogOut className="h-3 w-3" />
              退出登录
            </button>
          </div>
        )}
        <div className="rounded-xl bg-slate-900/90 p-2.5 ring-1 ring-slate-800">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            通用评测与数据中枢运行中
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
            多协议接入 · 通用算子引擎 · 数据双向闭环
          </p>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex h-screen w-64 shrink-0 flex-col bg-slate-950 text-slate-200 border-r border-slate-800">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-slate-950/60 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="flex h-full w-64 flex-col bg-slate-950 text-slate-200 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Global Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 truncate">
              <span className="text-xs font-medium text-slate-400 hidden sm:inline">EvalMesh</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="truncate text-sm font-semibold text-slate-900">{activeNav.label}</span>
              <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 md:inline">
                {activeNav.sub}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs text-slate-500 hover:border-indigo-300 hover:bg-white hover:text-slate-700 transition"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">快捷搜索...</span>
              <kbd className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 ring-1 ring-slate-200 sm:inline">
                Ctrl K
              </kbd>
            </button>
            <button
              onClick={() => handleNavigate('runs', { action: 'new' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition"
            >
              <Play className="h-3 w-3" />
              <span className="hidden sm:inline">发起评测</span>
            </button>
            {currentUser && (
              <button
                onClick={() => handleNavigate('security')}
                className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {currentUser.displayName}
              </button>
            )}
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-x-hidden">
          <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
            {activeTab === 'overview' && <OverviewPage onNavigate={handleNavigate} />}
            {activeTab === 'projects' && (
              <ProjectsPage
                key={`projects-${navPayload?.action === 'create' ? navNonce : 'list'}`}
                openCreateOnMount={navPayload?.action === 'create'}
                onToast={showToast}
              />
            )}
            {activeTab === 'datasets' && <DatasetsPage onToast={showToast} />}
            {activeTab === 'metrics' && <MetricsPage onToast={showToast} />}
            {activeTab === 'runs' && (
              <RunsPage
                key={`${navPayload?.runId ?? ''}-${navPayload?.action === 'new' ? navNonce : 'list'}`}
                initialRunId={navPayload?.runId}
                openNewOnMount={navPayload?.action === 'new'}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            )}
            {activeTab === 'compare' && <ComparePage onToast={showToast} />}
            {activeTab === 'datamesh' && <DataMeshPage onToast={showToast} />}
            {activeTab === 'governance' && <GovernancePage onToast={showToast} />}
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

      {/* Enhanced Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium text-white shadow-2xl transition ${
            toast.tone === 'error'
              ? 'bg-rose-600 ring-1 ring-rose-400/50'
              : 'bg-slate-900 ring-1 ring-indigo-500/40'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-100" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span className="leading-relaxed">{toast.msg}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-1 shrink-0 rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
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
