import React, { useEffect, useState } from 'react';
import {
  CloudDownload,
  Database,
  Download,
  FileUp,
  GitBranch,
  Info,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { DataSource, Dataset, DatasetCase, DatasetDetail, UserAccount } from '@evalmesh/shared';
import { api } from '../api/client';
import { canExecuteRuns, canManageDatasets } from '../utils/rbac';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  SegmentedControl,
  formatTime,
} from '../components/ui';

export function DatasetsPage({
  currentUser,
  onNavigate,
  onToast,
}: {
  currentUser?: UserAccount | null;
  onNavigate?: (tab: string, payload?: Record<string, string>) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const canEditDs = canManageDatasets(currentUser);
  const canRunEval = canExecuteRuns(currentUser);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [sources, setSources] = useState<DataSource[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DatasetDetail | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [addCaseOpen, setAddCaseOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [caseSearch, setCaseSearch] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [editingCase, setEditingCase] = useState<DatasetCase | null>(null);
  const [editCaseForm, setEditCaseForm] = useState({
    query: '',
    expectedAnswer: '',
    keywords: '',
    context: '',
    difficulty: 'medium' as 'easy' | 'medium' | 'hard',
  });
  const [deleteDsTarget, setDeleteDsTarget] = useState<Dataset | null>(null);
  const [deletingDs, setDeletingDs] = useState(false);
  const [importText, setImportText] = useState(
    `{"externalId":"IMP-001","input":{"query":"如何修改收货地址？"},"expected":{"answer":"未发货订单可在订单详情页直接点击修改地址，已发货订单需联系快递或客服协助拦截改址。","keywords":["订单详情页","修改地址","已发货"]},"difficulty":"easy"}\n{"externalId":"IMP-002","input":{"query":"企业对公转账怎么获取回执单？"},"expected":{"answer":"对公转账到账后可在企业工作台-资金明细中一键下载加盖电子章的银行收款回执单。","keywords":["企业工作台","资金明细","电子章"]},"difficulty":"medium"}`,
  );

  const [dsForm, setDsForm] = useState({
    code: '',
    name: '',
    description: '',
    version: 'v1.0.0',
    domain: '通用业务',
    sourceId: '',
  });

  const [caseMode, setCaseMode] = useState<'qa' | 'json'>('qa');
  const [caseForm, setCaseForm] = useState({
    externalId: '',
    query: '',
    expectedAnswer: '',
    keywords: '',
    context: '',
    inputJson: '{\n  "orderId": "ORD-1001",\n  "amount": 100\n}',
    expectedJson: '{\n  "assertions": [\n    { "path": "code", "op": "eq", "value": 200 },\n    { "path": "data.status", "op": "eq", "value": "OK" }\n  ]\n}',
    difficulty: 'medium' as 'easy' | 'medium' | 'hard',
  });

  const loadList = async () => {
    try {
      const [dsList, srcList] = await Promise.all([api.listDatasets(), api.listSources()]);
      setDatasets(dsList);
      setSources(srcList);
      if (!selectedId && dsList.length > 0) {
        setSelectedId(dsList[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载数据集失败', 'error');
    }
  };

  const loadDetail = async (id: string) => {
    try {
      setDetail(await api.getDataset(id));
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载数据集详情失败', 'error');
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    }
  }, [selectedId]);

  const handleSync = async (ds: Dataset) => {
    setSyncingId(ds.id);
    try {
      const res = await api.syncDataset(ds.id);
      if (!res.changed) {
        onToast(
          `「${ds.name}」已是最新快照 (${res.newVersion})，上游无新增或变更样本（核验 ${res.unchangedCount} 条一致）`,
        );
      } else {
        onToast(
          `同步完成：新增 ${res.addedCount} 条、更新 ${res.updatedCount} 条样本，版本升至 ${res.newVersion}（快照 ${res.snapshotId}）`,
        );
      }
      await loadList();
      if (selectedId === ds.id) await loadDetail(ds.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '同步数据中台失败', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleCreateDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createDataset({
        ...dsForm,
        sourceId: dsForm.sourceId || null,
        tags: [dsForm.domain],
      });
      onToast(`数据集「${created.name}」创建成功`);
      setCreateOpen(false);
      setDsForm({
        code: '',
        name: '',
        description: '',
        version: 'v1.0.0',
        domain: '通用业务',
        sourceId: '',
      });
      await loadList();
      setSelectedId(created.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '创建数据集失败', 'error');
    }
  };

  const handleAddCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      let inputObj: Record<string, unknown>;
      let expectedObj: Record<string, unknown>;
      if (caseMode === 'json') {
        try {
          inputObj = JSON.parse(caseForm.inputJson) as Record<string, unknown>;
          expectedObj = JSON.parse(caseForm.expectedJson) as Record<string, unknown>;
        } catch {
          onToast('JSON 格式不合法，请检查括号与引号', 'error');
          return;
        }
      } else {
        const keywords = caseForm.keywords
          .split(/[,，、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        inputObj = { query: caseForm.query.trim() };
        expectedObj = {
          answer: caseForm.expectedAnswer.trim(),
          ...(keywords.length > 0 ? { keywords } : {}),
        };
      }
      await api.addDatasetCases(detail.id, [
        {
          externalId: caseForm.externalId.trim() || undefined,
          input: inputObj,
          expected: expectedObj,
          context: caseForm.context.trim(),
          tags: [caseMode === 'json' ? '通用JSON' : '人工录入'],
          difficulty: caseForm.difficulty,
        },
      ]);
      onToast('评测用例已添加');
      setAddCaseOpen(false);
      setCaseForm((prev) => ({
        ...prev,
        externalId: '',
        query: '',
        expectedAnswer: '',
        keywords: '',
        context: '',
        difficulty: 'medium',
      }));
      await loadList();
      await loadDetail(detail.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '新增用例失败', 'error');
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    if (!detail) return;
    try {
      await api.deleteDatasetCase(detail.id, caseId);
      onToast('已删除该评测用例');
      await loadList();
      await loadDetail(detail.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const openEditCase = (c: DatasetCase) => {
    setEditingCase(c);
    setEditCaseForm({
      query: typeof c.input.query === 'string' ? c.input.query : JSON.stringify(c.input),
      expectedAnswer:
        typeof c.expected.answer === 'string' ? c.expected.answer : JSON.stringify(c.expected),
      keywords: Array.isArray(c.expected.keywords) ? c.expected.keywords.join(', ') : '',
      context: c.context ?? '',
      difficulty: c.difficulty,
    });
  };

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editingCase) return;
    try {
      const keywords = editCaseForm.keywords
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const nextInput =
        typeof editingCase.input.query === 'string'
          ? { ...editingCase.input, query: editCaseForm.query.trim() }
          : (() => {
              try {
                return JSON.parse(editCaseForm.query) as Record<string, unknown>;
              } catch {
                return { query: editCaseForm.query.trim() };
              }
            })();
      const nextExpected =
        typeof editingCase.expected.answer === 'string'
          ? {
              ...editingCase.expected,
              answer: editCaseForm.expectedAnswer.trim(),
              ...(keywords.length > 0 ? { keywords } : {}),
            }
          : (() => {
              try {
                const parsed = JSON.parse(editCaseForm.expectedAnswer) as Record<string, unknown>;
                return keywords.length > 0 ? { ...parsed, keywords } : parsed;
              } catch {
                return {
                  answer: editCaseForm.expectedAnswer.trim(),
                  ...(keywords.length > 0 ? { keywords } : {}),
                };
              }
            })();
      await api.updateDatasetCase(detail.id, editingCase.id, {
        input: nextInput,
        expected: nextExpected,
        context: editCaseForm.context.trim(),
        difficulty: editCaseForm.difficulty,
      });
      onToast(`已更新用例 ${editingCase.externalId}`);
      setEditingCase(null);
      await loadDetail(detail.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新用例失败', 'error');
    }
  };

  const handleExportJsonl = async () => {
    if (!detail) return;
    try {
      const res = await api.exportDatasetJsonl(detail.id);
      const blob = new Blob([res.jsonl], { type: 'application/x-ndjson;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`已导出 ${res.count} 条样本至 ${res.filename}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出失败', 'error');
    }
  };

  const handleConfirmDeleteDataset = async () => {
    if (!deleteDsTarget) return;
    setDeletingDs(true);
    try {
      await api.deleteDataset(deleteDsTarget.id);
      onToast(`已删除数据集「${deleteDsTarget.name}」`);
      const wasSelected = selectedId === deleteDsTarget.id;
      setDeleteDsTarget(null);
      const updatedList = await api.listDatasets();
      setDatasets(updatedList);
      if (wasSelected) {
        const nextId = updatedList[0]?.id ?? null;
        setSelectedId(nextId);
        if (!nextId) setDetail(null);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '删除数据集失败', 'error');
    } finally {
      setDeletingDs(false);
    }
  };

  const handleBatchImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      const lines = importText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        onToast('请输入至少一条 JSONL 或 CSV 数据', 'error');
        return;
      }

      const parsedCases: Array<Record<string, unknown>> = [];
      if (lines[0].startsWith('{')) {
        for (const line of lines) {
          const obj = JSON.parse(line) as Record<string, unknown>;
          parsedCases.push({
            externalId: obj.externalId ? String(obj.externalId) : undefined,
            input:
              typeof obj.input === 'object' && obj.input !== null
                ? obj.input
                : { query: String(obj.query ?? '') },
            expected:
              typeof obj.expected === 'object' && obj.expected !== null
                ? obj.expected
                : { answer: String(obj.answer ?? '') },
            context: String(obj.context ?? ''),
            tags: Array.isArray(obj.tags) ? obj.tags : ['批量导入'],
            difficulty: obj.difficulty ?? 'medium',
          });
        }
      } else {
        // Simple CSV: externalId,query,expectedAnswer,keywords(| separated),difficulty
        const startIdx = lines[0].toLowerCase().includes('query') ? 1 : 0;
        for (let i = startIdx; i < lines.length; i++) {
          const cols = lines[i].split(',').map((s) => s.trim());
          if (cols.length < 2) continue;
          const kws = cols[3] ? cols[3].split('|').filter(Boolean) : [];
          parsedCases.push({
            externalId: cols[0] || undefined,
            input: { query: cols[1] },
            expected: { answer: cols[2] ?? '', ...(kws.length > 0 ? { keywords: kws } : {}) },
            tags: ['CSV导入'],
            difficulty: cols[4] === 'hard' || cols[4] === 'easy' ? cols[4] : 'medium',
          });
        }
      }

      const res = await api.addDatasetCases(detail.id, parsedCases);
      onToast(`批量导入成功，共写入 ${res.upsertedCount} 条评测用例`);
      setImportOpen(false);
      await loadList();
      await loadDetail(detail.id);
    } catch (err) {
      onToast(err instanceof Error ? `导入解析失败：${err.message}` : '批量导入失败', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="评测数据集与数据中台同步"
        description="统一管理版本化黄金评测集，一键幂等拉取上游数据中台 DWD 样本并完整追踪血缘快照"
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            disabled={!canEditDs}
            title={canEditDs ? '新建评测数据集' : '仅管理员 / QA / 数据工程师可新建数据集'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white shadow-[0_1px_2px_rgba(15,118,110,0.2)] hover:bg-teal-800 transition disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            新建评测数据集
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Dataset List */}
        <div className="space-y-3 lg:col-span-4">
          {datasets.map((ds) => {
            const active = ds.id === selectedId;
            return (
              <div
                key={ds.id}
                onClick={() => setSelectedId(ds.id)}
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  active
                    ? 'border-teal-600/50 bg-teal-50/25 shadow-xs ring-1 ring-teal-600/15'
                    : 'border-slate-200/80 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">{ds.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {ds.code} · {ds.version}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/70 tabular-nums">
                    {ds.caseCount} 条
                  </span>
                </div>

                {ds.sourceTable && (
                  <div className="mt-3 rounded-xl bg-slate-50/80 px-3 py-2 text-[11px] ring-1 ring-slate-200/60">
                    <div className="flex items-center gap-1.5 font-medium text-slate-700">
                      <GitBranch className="h-3.5 w-3.5 text-teal-700" />
                      血缘来源：{ds.sourcePlatform}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-slate-500">
                      表：{ds.sourceTable}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-slate-400">
                      快照：{ds.lineageSnapshotId ?? '未同步'}
                    </div>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate">
                    更新于 {formatTime(ds.updatedAt)}
                    {ds.runCount !== undefined && ` · 已测 ${ds.runCount} 次`}
                  </span>
                  {ds.sourceId && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSync(ds);
                      }}
                      disabled={syncingId === ds.id || !canEditDs}
                      title={canEditDs ? '从上游数据中台同步样本' : '仅管理员 / QA / 数据工程师可同步'}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-teal-200/90 bg-teal-50/70 px-2.5 py-1 font-medium text-teal-800 hover:bg-teal-100/80 disabled:cursor-not-allowed disabled:opacity-45 transition"
                    >
                      <CloudDownload
                        className={`h-3 w-3 ${syncingId === ds.id ? 'animate-bounce' : ''}`}
                      />
                      {syncingId === ds.id ? '同步中...' : '从数据中台同步'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Cases Detail */}
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] lg:col-span-8 overflow-hidden flex flex-col">
          {detail ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Database className="h-4 w-4 text-teal-700" />
                    <h3 className="text-sm font-semibold text-slate-900">{detail.name}</h3>
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-medium text-teal-800 ring-1 ring-teal-200/60">
                      {detail.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{detail.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onNavigate && (
                    <button
                      onClick={() =>
                        onNavigate('runs', { action: 'new', datasetId: detail.id })
                      }
                      disabled={!canRunEval}
                      title={canRunEval ? '以此数据集发起评测' : '仅管理员 / 算法 / QA 可发起评测'}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200/90 bg-teal-50/80 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/80 transition disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Play className="h-3.5 w-3.5 text-teal-700" />
                      以此数据集发起评测
                    </button>
                  )}
                  <button
                    onClick={handleExportJsonl}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" />
                    导出
                  </button>
                  <button
                    onClick={() => setImportOpen(true)}
                    disabled={!canEditDs}
                    title={canEditDs ? '批量导入 JSONL / CSV' : '仅管理员 / QA / 数据工程师可导入'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <FileUp className="h-3.5 w-3.5 text-slate-500" />
                    导入
                  </button>
                  <button
                    onClick={() => setAddCaseOpen(true)}
                    disabled={!canEditDs}
                    title={canEditDs ? '新增评测用例' : '仅管理员 / QA / 数据工程师可新增用例'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-300 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增用例
                  </button>
                  <button
                    onClick={() => setDeleteDsTarget(detail)}
                    disabled={!canEditDs}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition disabled:cursor-not-allowed disabled:opacity-40"
                    title={canEditDs ? '删除数据集' : '仅管理员 / QA / 数据工程师可删除'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Dataset Case Count Breakdown & Purpose Strip */}
              {(() => {
                const easyCnt = detail.cases.filter((c) => c.difficulty === 'easy').length;
                const medCnt = detail.cases.filter((c) => c.difficulty === 'medium').length;
                const hardCnt = detail.cases.filter((c) => c.difficulty === 'hard').length;
                const syncedCnt = detail.cases.filter((c) =>
                  c.tags.some((t) => t.includes('同步')),
                ).length;
                return (
                  <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5 text-slate-700">
                        <span className="font-semibold text-slate-900 tabular-nums">
                          共 {detail.cases.length} 条评测样本
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                          基础 Easy {easyCnt}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                          中等 Medium {medCnt}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-rose-700">
                          困难 Hard {hardCnt}
                        </span>
                        {syncedCnt > 0 && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700">
                            含数据中台同步 {syncedCnt} 条
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        已用于历史评测 <strong className="text-slate-800">{detail.runCount ?? 0}</strong> 次
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Info className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                      <span>
                        用途：每次发起评测时，引擎会逐条发送以下样本给被测接口，按所选算子逐条打分并汇总通过率与门禁裁决（可在「评测执行中心 → 报告」查看每条结果）。
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Case Search & Difficulty Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-5 py-2.5">
                <SegmentedControl
                  size="xs"
                  value={difficultyFilter}
                  onChange={setDifficultyFilter}
                  options={[
                    { value: 'all', label: '全部难度', badge: detail.cases.length },
                    {
                      value: 'easy',
                      label: 'EASY',
                      badge: detail.cases.filter((c) => c.difficulty === 'easy').length,
                    },
                    {
                      value: 'medium',
                      label: 'MEDIUM',
                      badge: detail.cases.filter((c) => c.difficulty === 'medium').length,
                    },
                    {
                      value: 'hard',
                      label: 'HARD',
                      badge: detail.cases.filter((c) => c.difficulty === 'hard').length,
                    },
                  ]}
                />
                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={caseSearch}
                      onChange={(e) => setCaseSearch(e.target.value)}
                      placeholder="检索编号 / 问题 / 关键词..."
                      className="w-52 rounded-lg border border-slate-200 bg-white py-1 pl-8 pr-2.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 overflow-y-auto max-h-[600px]">
                {(() => {
                  const q = caseSearch.trim().toLowerCase();
                  const filtered = detail.cases.filter((c) => {
                    if (difficultyFilter !== 'all' && c.difficulty !== difficultyFilter) return false;
                    if (!q) return true;
                    return (
                      c.externalId.toLowerCase().includes(q) ||
                      JSON.stringify(c.input).toLowerCase().includes(q) ||
                      JSON.stringify(c.expected).toLowerCase().includes(q)
                    );
                  });
                  if (filtered.length === 0) {
                    return (
                      <div className="p-8">
                        <EmptyState
                          icon={Database}
                          title={detail.cases.length === 0 ? '该数据集暂无评测样本' : '未匹配到符合条件的用例'}
                          description={
                            detail.cases.length === 0
                              ? '可点击右上角新增用例、批量导入 JSONL/CSV，或从绑定的数据中台源表自动同步。'
                              : '尝试调整搜索关键字或难度筛选标签。'
                          }
                        />
                      </div>
                    );
                  }
                  return filtered.map((c) => (
                    <div key={c.id} className="p-4 hover:bg-slate-50/70 transition">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-zinc-900">
                            {c.externalId}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              c.difficulty === 'hard'
                                ? 'bg-rose-50 text-rose-700'
                                : c.difficulty === 'medium'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {c.difficulty}
                          </span>
                          {c.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEditCase(c)}
                            className="rounded p-1 text-slate-400 hover:bg-zinc-100 hover:text-zinc-700"
                            title="编辑用例"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteCase(c.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="删除用例"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-2 text-xs">
                        <div className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-slate-100">
                          <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                            输入 Input
                          </div>
                          <div className="text-slate-800 break-words">
                            {typeof c.input.query === 'string'
                              ? c.input.query
                              : JSON.stringify(c.input)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-50/50 p-2.5 ring-1 ring-emerald-100">
                          <div className="mb-1 text-[10px] font-semibold uppercase text-emerald-600">
                            标准答案 / 期望 Expected
                          </div>
                          <div className="text-slate-800 break-words">
                            {typeof c.expected.answer === 'string'
                              ? c.expected.answer
                              : JSON.stringify(c.expected)}
                          </div>
                          {Array.isArray(c.expected.keywords) && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {c.expected.keywords.map((kw) => (
                                <span
                                  key={String(kw)}
                                  className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800"
                                >
                                  要点：{String(kw)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-xs text-slate-400">请选择左侧评测数据集</div>
          )}
        </div>
      </div>

      {/* Create Dataset Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建评测数据集"
        subtitle="可绑定上游数据中台数据源，实现样本定期拉取与血缘自动登记"
      >
        <form onSubmit={handleCreateDataset} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">数据集编码 *</label>
              <input
                required
                value={dsForm.code}
                onChange={(e) => setDsForm({ ...dsForm, code: e.target.value })}
                placeholder="如 ds_search_bench"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-teal-600/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">数据集名称 *</label>
              <input
                required
                value={dsForm.name}
                onChange={(e) => setDsForm({ ...dsForm, name: e.target.value })}
                placeholder="如 搜索相关性评测集"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-teal-600/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">业务域</label>
              <input
                value={dsForm.domain}
                onChange={(e) => setDsForm({ ...dsForm, domain: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-teal-600/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">初始版本号</label>
              <input
                value={dsForm.version}
                onChange={(e) => setDsForm({ ...dsForm, version: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono focus:border-teal-600/60 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">绑定上游数据中台源表（可选）</label>
            <select
              value={dsForm.sourceId}
              onChange={(e) => setDsForm({ ...dsForm, sourceId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-teal-600/60 focus:outline-none"
            >
              <option value="">暂不绑定（纯本地维护）</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.platformName} · {s.sourceTable} ({s.name})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">描述</label>
            <textarea
              rows={2}
              value={dsForm.description}
              onChange={(e) => setDsForm({ ...dsForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-teal-600/60 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
            >
              创建数据集
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Case Modal */}
      <Modal
        open={addCaseOpen}
        onClose={() => setAddCaseOpen(false)}
        title={`新增评测用例 · ${detail?.name ?? ''}`}
        subtitle="支持文本问答模式与通用 JSON 断言模式，覆盖 AI、API、数据服务等全部项目类型"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleAddCase} className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              value={caseMode}
              onChange={setCaseMode}
              options={[
                { value: 'qa', label: '文本问答模式' },
                { value: 'json', label: '通用 JSON 模式' },
              ]}
            />
            {caseMode === 'json' && (
              <div className="flex flex-wrap gap-1">
                {[
                  {
                    label: 'API 多字段断言',
                    input: '{\n  "orderId": "ORD-1001"\n}',
                    expected: '{\n  "assertions": [\n    { "path": "code", "op": "eq", "value": 200 },\n    { "path": "data.status", "op": "eq", "value": "OK" }\n  ]\n}',
                  },
                  {
                    label: '数值精度校验',
                    input: '{\n  "sku": "SKU-99"\n}',
                    expected: '{\n  "amount": 199.5,\n  "relTolerancePct": 2\n}',
                  },
                  {
                    label: '正则契约校验',
                    input: '{\n  "userId": "U-1024"\n}',
                    expected: '{\n  "field": "ticketNo",\n  "pattern": "^TK-[0-9]{6}$"\n}',
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      setCaseForm((prev) => ({
                        ...prev,
                        inputJson: tpl.input,
                        expectedJson: tpl.expected,
                      }))
                    }
                    className="rounded-md bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-900 hover:bg-zinc-200/80"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">用例编号（可选）</label>
              <input
                value={caseForm.externalId}
                onChange={(e) => setCaseForm({ ...caseForm, externalId: e.target.value })}
                placeholder="如 CASE-001（留空自动生成）"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">难度等级</label>
              <select
                value={caseForm.difficulty}
                onChange={(e) =>
                  setCaseForm({
                    ...caseForm,
                    difficulty: e.target.value as 'easy' | 'medium' | 'hard',
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="easy">Easy 基础</option>
                <option value="medium">Medium 标准</option>
                <option value="hard">Hard 复杂边界</option>
              </select>
            </div>
          </div>

          {caseMode === 'qa' ? (
            <>
              <div>
                <label className="mb-1 block font-medium text-slate-700">输入问题 / Query *</label>
                <textarea
                  required
                  rows={2}
                  value={caseForm.query}
                  onChange={(e) => setCaseForm({ ...caseForm, query: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">标准期望回答 *</label>
                <textarea
                  required
                  rows={2}
                  value={caseForm.expectedAnswer}
                  onChange={(e) => setCaseForm({ ...caseForm, expectedAnswer: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  核心要点关键词（逗号分隔）
                </label>
                <input
                  value={caseForm.keywords}
                  onChange={(e) => setCaseForm({ ...caseForm, keywords: e.target.value })}
                  placeholder="如 7天, 原路退回, 免运费"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">输入载荷 Input JSON *</label>
                <textarea
                  required
                  rows={4}
                  value={caseForm.inputJson}
                  onChange={(e) => setCaseForm({ ...caseForm, inputJson: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-sky-200"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  期望结果 Expected JSON *（支持 assertions / numeric / pattern）
                </label>
                <textarea
                  required
                  rows={5}
                  value={caseForm.expectedJson}
                  onChange={(e) => setCaseForm({ ...caseForm, expectedJson: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-200"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddCaseOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
            >
              保存用例
            </button>
          </div>
        </form>
      </Modal>

      {/* Batch Import JSONL / CSV Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={`批量导入评测用例 · ${detail?.name ?? ''}`}
        subtitle="支持上传或粘贴 JSONL（每行一条 JSON）或 CSV（externalId,query,expectedAnswer,kw1|kw2,difficulty）"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleBatchImport} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">从本地文件加载（.jsonl / .csv）</label>
            <input
              type="file"
              accept=".jsonl,.json,.csv,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setImportText(String(reader.result ?? ''));
                reader.readAsText(file, 'utf-8');
              }}
              className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">导入内容预览 / 编辑</label>
            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-200 focus:border-teal-600/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
            >
              确认批量导入
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Case Modal */}
      <Modal
        open={Boolean(editingCase)}
        onClose={() => setEditingCase(null)}
        title={`编辑评测用例 · ${editingCase?.externalId ?? ''}`}
      >
        <form onSubmit={handleSaveCase} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">难度等级</label>
            <select
              value={editCaseForm.difficulty}
              onChange={(e) =>
                setEditCaseForm({
                  ...editCaseForm,
                  difficulty: e.target.value as 'easy' | 'medium' | 'hard',
                })
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              <option value="easy">Easy 基础</option>
              <option value="medium">Medium 标准</option>
              <option value="hard">Hard 复杂边界</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">输入问题 / JSON *</label>
            <textarea
              required
              rows={2}
              value={editCaseForm.query}
              onChange={(e) => setEditCaseForm({ ...editCaseForm, query: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">标准期望回答 / JSON *</label>
            <textarea
              required
              rows={3}
              value={editCaseForm.expectedAnswer}
              onChange={(e) =>
                setEditCaseForm({ ...editCaseForm, expectedAnswer: e.target.value })
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">核心要点关键词（逗号分隔）</label>
            <input
              value={editCaseForm.keywords}
              onChange={(e) => setEditCaseForm({ ...editCaseForm, keywords: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">上下文 / 备注</label>
            <input
              value={editCaseForm.context}
              onChange={(e) => setEditCaseForm({ ...editCaseForm, context: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingCase(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
            >
              保存修改
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteDsTarget)}
        title={`删除评测数据集「${deleteDsTarget?.name ?? ''}」`}
        description="将同时删除该数据集下的所有样本用例。若该数据集已被历史评测任务或定时巡检计划引用，系统将自动拦截保护并返回提示。"
        loading={deletingDs}
        onConfirm={handleConfirmDeleteDataset}
        onCancel={() => setDeleteDsTarget(null)}
      />
    </div>
  );
}
