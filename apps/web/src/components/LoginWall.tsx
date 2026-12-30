import React, { useState } from 'react';
import { ArrowRight, Layers, Lock, User } from 'lucide-react';
import type { AuthSession } from '@evalmesh/shared';
import { api, setStoredAuthToken } from '../api/client';

const DEMO_ACCOUNTS = [
  { username: 'admin', label: '平台管理员' },
  { username: 'engineer', label: '算法工程师' },
  { username: 'qa', label: '质量负责人' },
  { username: 'data_eng', label: '数据工程师' },
];

const HIGHLIGHTS = [
  {
    index: '01',
    title: '全类型通用接入中枢',
    desc: '支持 RAG、大模型、算法、微服务 API、数据服务及任意自定义项目类型，零改造透传直连。',
  },
  {
    index: '02',
    title: '12 大混合算子与门禁',
    desc: '语义 F1、LLM 裁判、数值精度、正则契约与嵌套多字段断言统一编排，自动裁决发版质量。',
  },
  {
    index: '03',
    title: '安全合规与数据闭环',
    desc: 'AES-256-GCM 凭证加密、RBAC 权限隔离、全链路审计与数据中台双向血缘回流。',
  },
];

export function LoginWall({
  seedDemo,
  onLoginSuccess,
}: {
  seedDemo: boolean;
  onLoginSuccess: (session: AuthSession) => void;
}) {
  const [username, setUsername] = useState(seedDemo ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await api.login(username.trim(), password);
      setStoredAuthToken(session.token);
      onLoginSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请检查用户名与密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#fafafa] text-zinc-900 lg:grid-cols-12">
      {/* Left Architectural Brand Column */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-zinc-200/80 bg-[#f4f4f5] p-12 lg:col-span-5 lg:flex">
        <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-60" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm ring-1 ring-white/10">
            <Layers className="h-4.5 w-4.5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight text-zinc-950">EvalMesh</span>
            <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 ring-1 ring-zinc-200/80">
              v3.1
            </span>
          </div>
        </div>

        <div className="relative max-w-md space-y-8">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
              Universal Evaluation Hub
            </p>
            <h1 className="mt-3 text-3xl font-semibold leading-[1.2] tracking-tight text-zinc-950">
              衡脉评测中台
              <br />
              统一质量度量中枢
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600">
              连接业务服务、AI 应用与数据中台，建立可复现、可审计、自动把关的标准化评测体系。
            </p>
          </div>

          <div className="space-y-4 border-t border-zinc-200/90 pt-6">
            {HIGHLIGHTS.map((item) => (
              <div key={item.index} className="flex gap-3.5">
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-teal-700">
                  {item.index}
                </span>
                <div>
                  <div className="text-xs font-semibold text-zinc-900">{item.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center justify-between text-[11px] text-zinc-400">
          <span>© 2026 EvalMesh Platform</span>
          <span className="inline-flex items-center gap-1.5 text-zinc-500">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Service Operational
          </span>
        </div>
      </aside>

      {/* Right Crisp Porcelain Sign-in Column */}
      <main className="flex flex-col items-center justify-center px-6 py-12 lg:col-span-7">
        <div className="w-full max-w-[400px]">
          {/* Mobile Brand Header */}
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-950">
              EvalMesh · 衡脉评测中台
            </span>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
              v3.1
            </span>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 shadow-[0_12px_36px_-14px_rgba(24,24,27,0.08)]">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight text-zinc-950">登录控制台</h2>
              <p className="mt-1.5 text-xs text-zinc-500">
                使用你的工作区账号验证身份，继续管理评测任务与质量门禁
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-700">登录账号</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    required
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="例如 admin"
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-700">登录密码</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-inset ring-white/10 transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {loading ? '正在验证身份...' : '安全登录控制台'}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            {seedDemo && (
              <div className="mt-6 border-t border-zinc-100 pt-5">
                <div className="mb-2.5 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>快速填充演示角色</span>
                  <span className="font-mono text-zinc-600">EvalMesh@2026</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword('EvalMesh@2026');
                        setError(null);
                      }}
                      className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-left text-[11px] transition hover:border-zinc-400 hover:bg-white"
                    >
                      <span className="font-mono font-semibold text-zinc-900">{acc.username}</span>
                      <span className="ml-1.5 text-zinc-500">{acc.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="mt-5 text-center text-[11px] text-zinc-400">
            凭证经 scrypt 加盐哈希与 HMAC 令牌签名保护
          </p>
        </div>
      </main>
    </div>
  );
}
