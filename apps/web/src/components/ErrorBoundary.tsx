import React from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '页面渲染发生未知异常',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[EvalMesh UI ErrorBoundary]', error, info.componentStack);
  }

  handleReturnOverview = (): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = '#overview';
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4 text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-7 shadow-[0_12px_36px_-14px_rgba(15,23,42,0.1)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900">页面渲染异常已隔离</h1>
              <p className="text-xs text-slate-500">EvalMesh-衡脉评测中台全局容错保护</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-mono text-[11px] text-slate-700 break-all">
            {this.state.errorMessage}
          </div>

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={this.handleReturnOverview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Home className="h-3.5 w-3.5" />
              返回总览页
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <RotateCw className="h-3.5 w-3.5" />
              刷新重试
            </button>
          </div>
        </div>
      </div>
    );
  }
}
