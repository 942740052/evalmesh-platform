import type {
  AdapterType,
  AlertChannelType,
  CaseDifficulty,
  ErrorCode,
  EvaluatorType,
  GateVerdict,
  MetricCategory,
  ProjectType,
  RunStatus,
  SinkEventStatus,
  TelemetryFeedback,
  TriggerSource,
  UserRole,
} from './enums.js';

export interface ApiResponse<T> {
  code: ErrorCode;
  message: string;
  data: T;
  requestId: string;
  timestamp: string;
  details?: unknown;
}

export interface AdapterConfig {
  simulatorProfile?: 'cs-rag' | 'risk-scorer' | 'marketing-llm';
  method?: 'POST' | 'GET' | 'PUT';
  bodyMode?: 'raw-input' | 'evalmesh-envelope' | 'template';
  requestBodyTemplate?: string;
  healthCheckUrl?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  responseTextPath?: string;
  modelName?: string;
  authUrl?: string;
  authUsername?: string;
  authPasswordEnv?: string;
  bearerTokenEnv?: string;
  workspaceId?: string;
  datasetId?: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string;
  type: ProjectType;
  owner: string;
  environment: string;
  adapterType: AdapterType;
  endpointUrl: string;
  adapterConfig: AdapterConfig;
  apiKey: string;
  baselineVersion: string;
  status: 'ACTIVE' | 'PAUSED';
  createdAt: string;
  updatedAt: string;
  stats?: {
    runCount: number;
    latestScore: number | null;
    latestVerdict: GateVerdict | null;
    latestRunAt: string | null;
  };
}

export interface DataSource {
  id: string;
  code: string;
  name: string;
  platformName: string;
  connectorType: 'mock-dataplatform' | 'http-pull' | 'edp-api-pull';
  endpointUrl: string;
  sourceTable: string;
  domain: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface Dataset {
  id: string;
  code: string;
  name: string;
  description: string;
  version: string;
  domain: string;
  tags: string[];
  sourceId: string | null;
  sourcePlatform: string | null;
  sourceTable: string | null;
  lineageSnapshotId: string | null;
  caseCount: number;
  runCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetCase {
  id: string;
  datasetId: string;
  externalId: string;
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
  context: string;
  tags: string[];
  difficulty: CaseDifficulty;
  createdAt: string;
}

export interface DatasetDetail extends Dataset {
  cases: DatasetCase[];
}

export interface MetricDefinition {
  id: string;
  code: string;
  name: string;
  description: string;
  category: MetricCategory;
  evaluatorType: EvaluatorType;
  config: Record<string, unknown>;
  defaultWeight: number;
  passThreshold: number;
  isBuiltin: boolean;
  createdAt: string;
}

export interface QualityGate {
  id: string;
  name: string;
  description: string;
  minOverallScore: number;
  minPassRate: number;
  maxP95LatencyMs: number;
  minSafetyScore: number;
  isDefault: boolean;
  createdAt: string;
}

export interface MetricScoreItem {
  metricCode: string;
  metricName: string;
  category: MetricCategory;
  score: number;
  weight: number;
  passed: boolean;
  reason: string;
}

export interface EvalRunMetricSummary {
  metricCode: string;
  metricName: string;
  category: MetricCategory;
  avgScore: number;
  weight: number;
  passRate: number;
}

export interface GateCheckDetail {
  rule: string;
  actual: number;
  threshold: number;
  passed: boolean;
  severity: 'BLOCK' | 'WARN';
}

export interface EvalRun {
  id: string;
  runNo: string;
  projectId: string;
  projectCode?: string;
  projectName?: string;
  targetVersion: string;
  datasetId: string;
  datasetCode?: string;
  datasetName?: string;
  datasetVersion?: string;
  lineageSnapshotId?: string | null;
  gateId: string;
  gateName?: string;
  metricCodes: string[];
  status: RunStatus;
  gateVerdict: GateVerdict;
  gateChecks: GateCheckDetail[];
  overallScore: number;
  passRate: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalTokens: number;
  totalCases: number;
  completedCases: number;
  passedCases: number;
  metricSummary: EvalRunMetricSummary[];
  triggerSource: TriggerSource;
  sinkDispatched: boolean;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface EvalCaseResult {
  id: string;
  runId: string;
  caseId: string;
  externalId: string;
  difficulty: CaseDifficulty;
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
  actualOutput: Record<string, unknown>;
  status: 'PASSED' | 'FAILED' | 'ERROR';
  caseScore: number;
  passed: boolean;
  latencyMs: number;
  tokenUsage: number;
  metricScores: MetricScoreItem[];
  errorMessage: string | null;
  createdAt: string;
}

export interface EvalRunDetail extends EvalRun {
  results: EvalCaseResult[];
}

export interface CaseCompareItem {
  caseId: string;
  externalId: string;
  inputPreview: string;
  baselineScore: number;
  candidateScore: number;
  scoreDelta: number;
  baselineLatencyMs: number;
  candidateLatencyMs: number;
  latencyDeltaMs: number;
  baselinePassed: boolean;
  candidatePassed: boolean;
  status: 'IMPROVED' | 'REGRESSED' | 'UNCHANGED';
  baselineOutputPreview: string;
  candidateOutputPreview: string;
}

export interface RunComparison {
  baselineRun: EvalRun;
  candidateRun: EvalRun;
  summary: {
    overallScoreDelta: number;
    passRateDelta: number;
    avgLatencyDeltaMs: number;
    p95LatencyDeltaMs: number;
    improvedCount: number;
    regressedCount: number;
    unchangedCount: number;
    recommendation: 'APPROVE_RELEASE' | 'REVIEW_NEEDED' | 'BLOCK_RELEASE';
    recommendationReason: string;
  };
  metricDeltas: Array<{
    metricCode: string;
    metricName: string;
    baselineScore: number;
    candidateScore: number;
    delta: number;
  }>;
  caseDiffs: CaseCompareItem[];
}

export interface DataSink {
  id: string;
  code: string;
  name: string;
  platformName: string;
  sinkType: 'mock-dataplatform' | 'http-webhook' | 'riskshield-feedback';
  endpointUrl: string;
  targetTable: string;
  enabled: boolean;
  createdAt: string;
}

export interface DataPlatformWideEvent {
  schemaVersion: '1.0';
  eventId: string;
  eventType: 'eval.run.completed';
  occurredAt: string;
  lineage: {
    sourcePlatform: string;
    sourceTable: string;
    datasetCode: string;
    datasetVersion: string;
    lineageSnapshotId: string;
  };
  project: {
    projectCode: string;
    projectName: string;
    projectType: ProjectType;
    targetVersion: string;
  };
  evaluation: {
    runId: string;
    runNo: string;
    triggerSource: TriggerSource;
    totalCases: number;
    passedCases: number;
    overallScore: number;
    passRate: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    gateVerdict: GateVerdict;
    metricBreakdown: Record<string, number>;
  };
}

export interface DataSinkEvent {
  id: string;
  sinkId: string;
  sinkName?: string;
  targetTable?: string;
  runId: string;
  runNo?: string;
  eventType: string;
  status: SinkEventStatus;
  httpStatus: number | null;
  payload: DataPlatformWideEvent;
  responseText: string | null;
  retryCount: number;
  createdAt: string;
  deliveredAt: string | null;
}

export interface TelemetryTrace {
  id: string;
  projectId: string;
  projectCode?: string;
  projectName?: string;
  traceId: string;
  version: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  latencyMs: number;
  userFeedback: TelemetryFeedback;
  metadata: Record<string, unknown>;
  promotedDatasetId: string | null;
  createdAt: string;
}

export interface MockDataPlatformRecord {
  id: string;
  targetTable: string;
  eventId: string;
  projectCode: string;
  targetVersion: string;
  datasetCode: string;
  lineageSnapshotId: string;
  overallScore: number;
  passRate: number;
  p95LatencyMs: number;
  gateVerdict: GateVerdict;
  payload: DataPlatformWideEvent;
  ingestedAt: string;
}

export interface DashboardOverview {
  kpis: {
    totalProjects: number;
    totalDatasets: number;
    totalCases: number;
    totalRuns: number;
    gatePassRate: number;
    avgOverallScore: number;
    sinkDeliveryRate: number;
    telemetryCount: number;
  };
  scoreTrend: Array<{
    runNo: string;
    projectName: string;
    targetVersion: string;
    overallScore: number;
    passRate: number;
    avgLatencyMs: number;
    gateVerdict: GateVerdict;
    createdAt: string;
  }>;
  projectHealth: Array<{
    projectId: string;
    projectCode: string;
    projectName: string;
    projectType: ProjectType;
    baselineVersion: string;
    latestScore: number | null;
    latestPassRate: number | null;
    latestVerdict: GateVerdict | null;
    runCount: number;
  }>;
  recentRuns: EvalRun[];
  dataMeshSummary: {
    upstreamSources: number;
    downstreamSinks: number;
    deliveredEvents: number;
    failedEvents: number;
    warehouseRows: number;
  };
}

export interface EvalSchedule {
  id: string;
  name: string;
  projectId: string;
  projectName?: string;
  targetVersion: string;
  datasetId: string;
  datasetName?: string;
  gateId: string;
  metricCodes: string[];
  cronExpr: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunId: string | null;
  lastVerdict: GateVerdict | null;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface AlertChannel {
  id: string;
  name: string;
  channelType: AlertChannelType;
  webhookUrl: string;
  triggerOn: Array<'WARN' | 'BLOCK'>;
  enabled: boolean;
  createdAt: string;
}

export interface AlertLog {
  id: string;
  channelId: string;
  channelName?: string;
  channelType?: AlertChannelType;
  runId: string;
  runNo?: string;
  projectName?: string;
  verdict: GateVerdict;
  status: 'SENT' | 'FAILED';
  title: string;
  content: string;
  responseText: string | null;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  department: string;
  status: 'ACTIVE' | 'DISABLED';
  createdAt: string;
}

export interface AuthSession {
  token: string;
  user: UserAccount;
  permissions: string[];
}

export interface AuditLogEntry {
  id: string;
  actorUsername: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  requestId: string;
  createdAt: string;
}
