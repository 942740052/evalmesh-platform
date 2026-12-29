import React, { useState } from 'react';
import { Lock, ShieldCheck, Sparkles, User } from 'lucide-react';
import type { AuthSession } from '@evalmesh/shared';
import { api, setStoredAuthToken } from '../api/client';

const DEMO_ACCOUNTS = [
  { username: 'admin', label: '平台管理员' },
  { username: 'engineer', label: '算法工程师' },
  { username: 'qa', label: '质量负责人' },
  { username: 'data_eng', label: '数据中台工程师' },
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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-4 text-slate-100">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/90 p-8 shadow-2xl backdrop-blur-md">
        <div className="mb-7 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-sky-500 text-white shadow-lg shadow-indigo-500/30">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">EvalMesh-衡脉评测中台</h1>
            <p className="text-xs text-indigo-300">企业级统一质量度量与数据中台联动平台 · v2.1</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">登录账号</label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入用户名（如 admin）"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">登录密码</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/50 transition hover:bg-indigo-500 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {loading ? '正在验证身份...' : '安全登录控制台'}
          </button>
        </form>

        {seedDemo && (
          <div className="mt-6 border-t border-slate-800 pt-5">
            <div className="mb-2.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>演示环境快速填充角色</span>
              <span className="font-mono text-indigo-300">默认密码：EvalMesh@2026</span>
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
                  className="rounded-lg border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-left text-[11px] transition hover:border-indigo-500 hover:bg-slate-800"
                >
                  <span className="font-mono font-semibold text-white">{acc.username}</span>
                  <span className="ml-1.5 text-slate-400">{acc.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
