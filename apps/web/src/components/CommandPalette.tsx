import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Database,
  FolderGit2,
  Gauge,
  GitCompareArrows,
  LayoutDashboard,
  Play,
  PlayCircle,
  Search,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type { Dataset, Project } from '@evalmesh/shared';
import { api } from '../api/client';

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: string, payload?: Record<string, string>) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
    void Promise.all([
      api.listProjects().catch(() => [] as Project[]),
      api.listDatasets().catch(() => [] as Dataset[]),
    ]).then(([p, d]) => {
      setProjects(p);
      setDatasets(d);
    });
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const go = (tab: string, payload?: Record<string, string>) => {
      onNavigate(tab, payload);
      onClose();
    };

    const actions: PaletteItem[] = [
      {
        id: 'act-new-run',
        group: '快捷操作',
        title: '发起新评测任务',
        subtitle: '非阻塞异步执行 · 支持多 Worker 并发与实时进度',
        icon: Play,
        onSelect: () => go('runs', { action: 'new' }),
      },
      {
        id: 'act-projects',
        group: '快捷操作',
        title: '管理接入项目',
        subtitle: '配置远程 Endpoint、AES 密钥与状态启停',
        icon: FolderGit2,
        onSelect: () => go('projects'),
      },
      {
        id: 'act-backup',
        group: '快捷操作',
        title: '权限审计与平台配置备份',
        subtitle: '切换 RBAC 角色、导出脱敏 JSON 配置快照',
        icon: ShieldCheck,
        onSelect: () => go('security'),
      },
    ];

    const navs: PaletteItem[] = [
      { id: 'nav-overview', group: '页面导航', title: '总览驾驶舱', subtitle: 'Overview', icon: LayoutDashboard, onSelect: () => go('overview') },
      { id: 'nav-projects', group: '页面导航', title: '接入项目管理', subtitle: 'Projects', icon: FolderGit2, onSelect: () => go('projects') },
      { id: 'nav-datasets', group: '页面导航', title: '评测集与同步', subtitle: 'Datasets', icon: Database, onSelect: () => go('datasets') },
      { id: 'nav-metrics', group: '页面导航', title: '指标与门禁', subtitle: 'Metrics & Gates', icon: Gauge, onSelect: () => go('metrics') },
      { id: 'nav-runs', group: '页面导航', title: '评测执行中心', subtitle: 'Evaluation Runs', icon: PlayCircle, onSelect: () => go('runs') },
      { id: 'nav-compare', group: '页面导航', title: '多版本对比', subtitle: 'Regression A/B', icon: GitCompareArrows, onSelect: () => go('compare') },
      { id: 'nav-datamesh', group: '页面导航', title: '数据中台互联', subtitle: 'Data Mesh Hub', icon: Share2, onSelect: () => go('datamesh') },
      { id: 'nav-governance', group: '页面导航', title: '巡检与告警', subtitle: 'Schedules & Alerts', icon: BellRing, onSelect: () => go('governance') },
      { id: 'nav-security', group: '页面导航', title: '权限与审计', subtitle: 'RBAC & Audit', icon: ShieldCheck, onSelect: () => go('security') },
    ];

    const projectItems: PaletteItem[] = projects.map((p) => ({
      id: `prj-${p.id}`,
      group: '接入项目',
      title: p.name,
      subtitle: `${p.code} · ${p.environment} · 基线 ${p.baselineVersion}`,
      icon: FolderGit2,
      onSelect: () => go('projects'),
    }));

    const datasetItems: PaletteItem[] = datasets.map((d) => ({
      id: `ds-${d.id}`,
      group: '评测数据集',
      title: d.name,
      subtitle: `${d.code} · ${d.version} · ${d.caseCount} 条样本`,
      icon: Database,
      onSelect: () => go('datasets'),
    }));

    return [...actions, ...navs, ...projectItems, ...datasetItems];
  }, [projects, datasets, onNavigate, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/55 px-4 pt-[12vh] backdrop-blur-xs"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                filtered[activeIndex].onSelect();
              }
            }}
            placeholder="搜索页面、接入项目、数据集或快捷操作..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">未找到匹配的页面或资产</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold">{item.title}</span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                          {item.group}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{item.subtitle}</div>
                    </div>
                  </div>
                  <ArrowRight
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-indigo-600' : 'text-slate-300'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[10px] text-slate-500">
          <span>↑↓ 选择 · Enter 跳转 · Esc 关闭</span>
          <span>EvalMesh v3.0 Command Palette</span>
        </div>
      </div>
    </div>
  );
}
