import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { GateVerdict, RunStatus, SinkEventStatus } from '@evalmesh/shared';

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function VerdictBadge({ verdict }: { verdict: GateVerdict | null | undefined }) {
  if (!verdict || verdict === 'PENDING') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        待裁决
      </span>
    );
  }
  if (verdict === 'PASS') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        PASS 通过
      </span>
    );
  }
  if (verdict === 'WARN') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        WARN 预警
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      BLOCK 阻断
    </span>
  );
}

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const styles: Record<RunStatus, { cls: string; label: string }> = {
    QUEUED: { cls: 'bg-zinc-100 text-zinc-600 ring-1 ring-inset ring-zinc-200/80', label: '排队中' },
    RUNNING: { cls: 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200/80 animate-pulse', label: '执行中' },
    COMPLETED: { cls: 'bg-zinc-50 text-zinc-700 ring-1 ring-inset ring-zinc-200/80', label: '已完成' },
    FAILED: { cls: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80', label: '异常终止' },
  };
  const s = styles[status];
  return (
    <span className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-md px-2 py-0.5 text-xs font-medium ${s.cls}`}>
      {s.label}
    </span>
  );
}

export function SinkStatusBadge({ status }: { status: SinkEventStatus }) {
  if (status === 'DELIVERED') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
        已回流
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
        投递失败
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200">
      待投递
    </span>
  );
}

export function ScorePill({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) {
    return <span className="text-slate-400">—</span>;
  }
  const color =
    score >= 85
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : score >= 70
        ? 'text-amber-700 bg-amber-50 border-amber-200'
        : 'text-rose-700 bg-rose-50 border-rose-200';
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${color}`}
    >
      {score.toFixed(1)}
    </span>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-xl',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-[3px] animate-[fadeIn_140ms_ease-out]"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-[0_24px_64px_-16px_rgba(24,24,27,0.22)] flex flex-col animate-[scaleIn_160ms_cubic-bezier(0.16,1,0.3,1)]`}
      >
        <div className="flex items-start justify-between border-b border-zinc-100 px-6 py-4">
          <div className="min-w-0 pr-3">
            <h3 className="text-[15px] font-semibold tracking-tight text-zinc-900">{title}</h3>
            {subtitle && <p className="mt-1 text-xs leading-relaxed text-zinc-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = '确认删除',
  cancelText = '取消',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'warning';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3.5 text-xs">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            tone === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="leading-relaxed text-slate-600 pt-1">{description}</p>
      </div>
      <div className="mt-5 flex justify-end gap-2 text-xs">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50 transition disabled:opacity-50"
        >
          {cancelText}
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading}
          className={`rounded-lg px-4 py-2 font-semibold text-white transition disabled:opacity-50 ${
            tone === 'danger'
              ? 'bg-rose-600 hover:bg-rose-700'
              : 'bg-amber-600 hover:bg-amber-700'
          }`}
        >
          {loading ? '处理中...' : confirmText}
        </button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white shadow-[0_1px_2px_rgba(15,118,110,0.2)] hover:bg-teal-800 transition"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ variant = 'cards', count = 4 }: { variant?: 'cards' | 'table' | 'overview'; count?: number }) {
  if (variant === 'overview') {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="h-3 w-24 rounded bg-slate-200" />
              <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
              <div className="mt-3 h-2.5 w-32 rounded bg-slate-100" />
            </div>
          ))}
        </div>
        <div className="h-32 rounded-2xl bg-slate-200/80" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="h-72 rounded-2xl border border-slate-200/80 bg-white lg:col-span-2" />
          <div className="h-72 rounded-2xl border border-slate-200/80 bg-white" />
        </div>
      </div>
    );
  }
  if (variant === 'table') {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 animate-pulse">
        <div className="h-8 rounded-lg bg-slate-100" />
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="h-12 rounded-lg bg-slate-50" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-44 rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="mt-2 h-3 w-64 rounded bg-slate-100" />
          <div className="mt-5 h-16 rounded-xl bg-slate-50" />
        </div>
      ))}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
}: {
  options: Array<{ value: T; label: string; badge?: string | number }>;
  value: T;
  onChange: (next: T) => void;
  size?: 'xs' | 'sm';
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-xl bg-slate-100/90 p-1 ring-1 ring-slate-200/70">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition ${
              size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              active
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {opt.label}
            {opt.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0 text-[10px] tabular-nums ${
                  active ? 'bg-teal-50 text-teal-700' : 'bg-slate-200/70 text-slate-500'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">{actions}</div>}
    </div>
  );
}
