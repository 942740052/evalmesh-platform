import type {
  AlertChannel,
  AlertLog,
  ApiResponse,
  AuditLogEntry,
  AuthSession,
  DashboardOverview,
  DataSink,
  DataSinkEvent,
  DataSource,
  Dataset,
  DatasetDetail,
  EvalRun,
  EvalRunDetail,
  EvalSchedule,
  MetricDefinition,
  MockDataPlatformRecord,
  Project,
  QualityGate,
  RunComparison,
  TelemetryTrace,
  UserAccount,
} from '@evalmesh/shared';

const BASE = './api/v1';
const TOKEN_STORAGE_KEY = 'evalmesh_auth_token';

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token && !path.startsWith('/open/') ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const rawText = await res.text();
  let json: ApiResponse<T> | null = null;
  try {
    json = JSON.parse(rawText) as ApiResponse<T>;
  } catch {
    if (!res.ok) {
      throw new Error(`服务网关响应异常 (HTTP ${res.status})`);
    }
    throw new Error('接口返回了非 JSON 格式响应');
  }

  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/open/')) {
    setStoredAuthToken(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('evalmesh:unauthorized'));
    }
  }
  if (!res.ok || json.code !== 'OK') {
    throw new Error(json.message || `请求失败 (${res.status})`);
  }
  return json.data;
}

export const api = {
  getOverview: () => request<DashboardOverview>('/dashboard/overview'),

  // Projects
  listProjects: (params?: { type?: string; keyword?: string }) => {
    const q = new URLSearchParams();
    if (params?.type && params.type !== 'all') q.set('type', params.type);
    if (params?.keyword) q.set('keyword', params.keyword);
    const qs = q.toString();
    return request<Project[]>(`/projects${qs ? `?${qs}` : ''}`);
  },
  createProject: (body: Record<string, unknown>) =>
    request<Project>('/projects', { method: 'POST', body: JSON.stringify(body) }),
  updateProject: (id: string, body: Record<string, unknown>) =>
    request<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProject: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/projects/${id}`, { method: 'DELETE' }),
  rotateProjectKey: (id: string) =>
    request<{ id: string; apiKey: string }>(`/projects/${id}/rotate-key`, { method: 'POST' }),
  pingProject: (id: string) =>
    request<{ reachable: boolean; latencyMs: number; statusText: string; checkedAt: string }>(
      `/projects/${id}/ping`,
      { method: 'POST' },
    ),

  // Datasets
  listDatasets: () => request<Dataset[]>('/datasets'),
  getDataset: (id: string) => request<DatasetDetail>(`/datasets/${id}`),
  createDataset: (body: Record<string, unknown>) =>
    request<Dataset>('/datasets', { method: 'POST', body: JSON.stringify(body) }),
  addDatasetCases: (datasetId: string, cases: Array<Record<string, unknown>>) =>
    request<{ datasetId: string; upsertedCount: number }>(`/datasets/${datasetId}/cases`, {
      method: 'POST',
      body: JSON.stringify({ cases }),
    }),
  updateDatasetCase: (datasetId: string, caseId: string, body: Record<string, unknown>) =>
    request<DatasetDetail['cases'][number]>(`/datasets/${datasetId}/cases/${caseId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteDatasetCase: (datasetId: string, caseId: string) =>
    request<{ deleted: boolean }>(`/datasets/${datasetId}/cases/${caseId}`, { method: 'DELETE' }),
  deleteDataset: (datasetId: string) =>
    request<{ id: string; deleted: boolean }>(`/datasets/${datasetId}`, { method: 'DELETE' }),
  exportDatasetJsonl: (datasetId: string) =>
    request<{ id: string; code: string; version: string; filename: string; count: number; jsonl: string }>(
      `/datasets/${datasetId}/export?format=json`,
    ),
  syncDataset: (datasetId: string) =>
    request<{
      snapshotId: string;
      syncedCount: number;
      addedCount: number;
      updatedCount: number;
      unchangedCount: number;
      changed: boolean;
      newVersion: string;
      syncedAt: string;
    }>(`/datasets/${datasetId}/sync`, { method: 'POST' }),

  // Metrics & Gates
  listMetrics: () => request<MetricDefinition[]>('/metrics'),
  createMetric: (body: Record<string, unknown>) =>
    request<MetricDefinition>('/metrics', { method: 'POST', body: JSON.stringify(body) }),
  deleteMetric: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/metrics/${id}`, { method: 'DELETE' }),
  listGates: () => request<QualityGate[]>('/gates'),
  createGate: (body: Record<string, unknown>) =>
    request<QualityGate>('/gates', { method: 'POST', body: JSON.stringify(body) }),
  updateGate: (id: string, body: Record<string, unknown>) =>
    request<QualityGate>(`/gates/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteGate: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/gates/${id}`, { method: 'DELETE' }),

  // Runs & Compare
  listRuns: (params?: { projectId?: string; verdict?: string }) => {
    const q = new URLSearchParams();
    if (params?.projectId && params.projectId !== 'all') q.set('projectId', params.projectId);
    if (params?.verdict && params.verdict !== 'all') q.set('verdict', params.verdict);
    const qs = q.toString();
    return request<EvalRun[]>(`/runs${qs ? `?${qs}` : ''}`);
  },
  getRun: (id: string) => request<EvalRunDetail>(`/runs/${id}`),
  createRun: (body: Record<string, unknown>) =>
    request<EvalRun>('/runs', { method: 'POST', body: JSON.stringify(body) }),
  compareRuns: (baselineRunId: string, candidateRunId: string) =>
    request<RunComparison>(
      `/runs/compare?baselineRunId=${encodeURIComponent(baselineRunId)}&candidateRunId=${encodeURIComponent(candidateRunId)}`,
    ),

  // Data Mesh
  listSources: () => request<DataSource[]>('/datamesh/sources'),
  createSource: (body: Record<string, unknown>) =>
    request<DataSource>('/datamesh/sources', { method: 'POST', body: JSON.stringify(body) }),
  deleteSource: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/datamesh/sources/${id}`, { method: 'DELETE' }),
  listSinks: () => request<DataSink[]>('/datamesh/sinks'),
  createSink: (body: Record<string, unknown>) =>
    request<DataSink>('/datamesh/sinks', { method: 'POST', body: JSON.stringify(body) }),
  deleteSink: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/datamesh/sinks/${id}`, { method: 'DELETE' }),
  toggleSink: (id: string) =>
    request<{ id: string; enabled: boolean }>(`/datamesh/sinks/${id}/toggle`, { method: 'PATCH' }),
  listSinkEvents: () => request<DataSinkEvent[]>('/datamesh/events'),
  retrySinkEvent: (id: string) =>
    request<DataSinkEvent>(`/datamesh/events/${id}/retry`, { method: 'POST' }),
  listWarehouseRecords: () => request<MockDataPlatformRecord[]>('/datamesh/warehouse'),
  listTelemetry: () => request<TelemetryTrace[]>('/datamesh/telemetry'),
  promoteTelemetry: (id: string, body: Record<string, unknown>) =>
    request<{ caseId: string; externalId: string; datasetId: string }>(
      `/datamesh/telemetry/${id}/promote`,
      { method: 'POST', body: JSON.stringify(body) },
    ),

  // Open API live test helper
  reportTelemetryViaOpenApi: (apiKey: string, body: Record<string, unknown>) =>
    request<{ id: string; projectCode: string; traceId: string; acceptedAt: string }>(
      '/open/telemetry',
      {
        method: 'POST',
        headers: { 'X-EvalMesh-Key': apiKey },
        body: JSON.stringify(body),
      },
    ),

  // Governance (Schedules & Alerts) + Report Export
  listSchedules: () => request<EvalSchedule[]>('/governance/schedules'),
  createSchedule: (body: Record<string, unknown>) =>
    request<EvalSchedule>('/governance/schedules', { method: 'POST', body: JSON.stringify(body) }),
  toggleSchedule: (id: string) =>
    request<{ id: string; enabled: boolean }>(`/governance/schedules/${id}/toggle`, {
      method: 'PATCH',
    }),
  triggerSchedule: (id: string) =>
    request<EvalRun>(`/governance/schedules/${id}/trigger`, { method: 'POST' }),
  deleteSchedule: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/governance/schedules/${id}`, { method: 'DELETE' }),
  listAlertChannels: () => request<AlertChannel[]>('/governance/alerts/channels'),
  createAlertChannel: (body: Record<string, unknown>) =>
    request<AlertChannel>('/governance/alerts/channels', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  toggleAlertChannel: (id: string) =>
    request<{ id: string; enabled: boolean }>(`/governance/alerts/channels/${id}/toggle`, {
      method: 'PATCH',
    }),
  testAlertChannel: (id: string) =>
    request<{
      channelId: string;
      channelName: string;
      channelType: string;
      status: 'SENT' | 'FAILED';
      responseText: string;
      testedAt: string;
    }>(`/governance/alerts/channels/${id}/test`, { method: 'POST' }),
  deleteAlertChannel: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/governance/alerts/channels/${id}`, {
      method: 'DELETE',
    }),
  listAlertLogs: () => request<AlertLog[]>('/governance/alerts/logs'),
  exportRunReportJson: (runId: string) =>
    request<{ runNo: string; filename: string; markdown: string }>(
      `/runs/${runId}/export?format=json`,
    ),
  cancelRun: (runId: string) =>
    request<{ id: string; cancelled: boolean }>(`/runs/${runId}/cancel`, { method: 'POST' }),
  rerunRun: (runId: string, body?: { waitForCompletion?: boolean; concurrency?: number }) =>
    request<EvalRun>(`/runs/${runId}/rerun`, {
      method: 'POST',
      body: JSON.stringify(body ?? { waitForCompletion: false }),
    }),
  deleteRun: (runId: string) =>
    request<{ id: string; deleted: boolean }>(`/runs/${runId}`, { method: 'DELETE' }),

  // Auth, RBAC & Audit
  getAuthStatus: () =>
    request<{ requireAuth: boolean; seedDemo: boolean; version: string }>('/auth/status'),
  login: (username: string, password: string) =>
    request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ updated: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  getMe: () => request<{ user: UserAccount; permissions: string[] }>('/auth/me'),
  listUsers: () => request<UserAccount[]>('/auth/users'),
  createUser: (body: Record<string, unknown>) =>
    request<UserAccount>('/auth/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: string, body: Record<string, unknown>) =>
    request<UserAccount>(`/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  exportPlatformBackup: () =>
    request<{
      version: string;
      exportedAt: string;
      sanitized: boolean;
      counts: Record<string, number>;
      data: Record<string, unknown>;
    }>('/auth/backup'),
  restorePlatformBackup: (payload: Record<string, unknown>) =>
    request<{
      restored: Record<string, number>;
      skippedExisting: number;
      restoredAt: string;
    }>('/auth/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAuditLogs: (role?: string) => {
    const qs = role && role !== 'all' ? `?role=${encodeURIComponent(role)}` : '';
    return request<AuditLogEntry[]>(`/auth/audit-logs${qs}`);
  },
  getRuntimeConfig: () =>
    request<{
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
    }>('/auth/runtime-config'),
};
