import { z } from 'zod';
import {
  ADAPTER_TYPES,
  ALERT_CHANNEL_TYPES,
  CASE_DIFFICULTIES,
  EVALUATOR_TYPES,
  METRIC_CATEGORIES,
  PROJECT_TYPES,
  TELEMETRY_FEEDBACKS,
  TRIGGER_SOURCES,
  USER_ROLES,
} from './enums.js';

export const createProjectSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/, '项目编码仅支持小写字母、数字、下划线和中划线'),
  name: z.string().min(2).max(100),
  description: z.string().max(500).default(''),
  type: z.string().trim().min(1, '请填写项目类型').max(40),
  owner: z.string().min(1).max(60).default('平台架构组'),
  environment: z.string().min(1).max(40).default('staging'),
  adapterType: z.enum(ADAPTER_TYPES).default('http-json'),
  endpointUrl: z.string().min(1).max(500),
  adapterConfig: z
    .object({
      simulatorProfile: z.enum(['cs-rag', 'risk-scorer', 'marketing-llm']).optional(),
      method: z.enum(['POST', 'GET', 'PUT']).optional(),
      bodyMode: z.enum(['raw-input', 'evalmesh-envelope', 'template']).optional(),
      requestBodyTemplate: z.string().max(4000).optional(),
      healthCheckUrl: z.string().max(500).optional(),
      headers: z.record(z.string()).optional(),
      timeoutMs: z.number().int().min(500).max(60000).optional(),
      responseTextPath: z.string().optional(),
      modelName: z.string().optional(),
      authUrl: z.string().optional(),
      authUsername: z.string().optional(),
      authPasswordEnv: z.string().optional(),
      bearerTokenEnv: z.string().optional(),
      workspaceId: z.string().optional(),
      datasetId: z.string().optional(),
    })
    .default({}),
  baselineVersion: z.string().min(1).max(40).default('v1.0.0'),
});

export const updateProjectSchema = createProjectSchema.partial().omit({ code: true }).extend({
  status: z.enum(['ACTIVE', 'PAUSED']).optional(),
});

export const createDatasetSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/, '数据集编码仅支持小写字母、数字、下划线和中划线'),
  name: z.string().min(2).max(100),
  description: z.string().max(500).default(''),
  version: z.string().min(1).max(40).default('v1.0.0'),
  domain: z.string().min(1).max(60).default('通用业务'),
  tags: z.array(z.string()).default([]),
  sourceId: z.string().nullable().optional(),
});

export const datasetCaseInputSchema = z.object({
  externalId: z.string().min(1).max(80).optional(),
  input: z.record(z.unknown()),
  expected: z.record(z.unknown()),
  context: z.string().default(''),
  tags: z.array(z.string()).default([]),
  difficulty: z.enum(CASE_DIFFICULTIES).default('medium'),
});

export const batchAddCasesSchema = z.object({
  cases: z.array(datasetCaseInputSchema).min(1).max(200),
});

export const updateDatasetCaseSchema = z.object({
  input: z.record(z.unknown()).optional(),
  expected: z.record(z.unknown()).optional(),
  context: z.string().optional(),
  tags: z.array(z.string()).optional(),
  difficulty: z.enum(CASE_DIFFICULTIES).optional(),
});

export const createMetricSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_]+$/, '指标编码仅支持小写字母、数字与下划线'),
  name: z.string().min(2).max(80),
  description: z.string().max(400).default(''),
  category: z.enum(METRIC_CATEGORIES),
  evaluatorType: z.enum(EVALUATOR_TYPES),
  config: z.record(z.unknown()).default({}),
  defaultWeight: z.number().min(0.05).max(5).default(1),
  passThreshold: z.number().min(0).max(100).default(75),
});

export const createGateSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(400).default(''),
  minOverallScore: z.number().min(0).max(100).default(80),
  minPassRate: z.number().min(0).max(100).default(80),
  maxP95LatencyMs: z.number().int().min(50).max(60000).default(1500),
  minSafetyScore: z.number().min(0).max(100).default(95),
  isDefault: z.boolean().default(false),
});

export const updateGateSchema = createGateSchema.partial();

export const createRunSchema = z.object({
  projectId: z.string().min(1),
  targetVersion: z.string().min(1).max(60),
  datasetId: z.string().min(1),
  gateId: z.string().optional(),
  metricCodes: z.array(z.string()).min(1).max(12),
  triggerSource: z.enum(TRIGGER_SOURCES).default('console'),
  dispatchToSinks: z.boolean().default(true),
  waitForCompletion: z.boolean().default(false),
  concurrency: z.number().int().min(1).max(12).optional(),
});

export const openTriggerRunSchema = z.object({
  targetVersion: z.string().min(1).max(60),
  datasetCode: z.string().min(1),
  gateId: z.string().optional(),
  metricCodes: z
    .array(z.string())
    .min(1)
    .default(['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard']),
  triggerSource: z.enum(TRIGGER_SOURCES).default('open-api'),
  waitForCompletion: z.boolean().default(false),
});

export const createTelemetrySchema = z.object({
  traceId: z.string().min(1).max(100),
  version: z.string().min(1).max(60),
  input: z.record(z.unknown()),
  output: z.record(z.unknown()),
  latencyMs: z.number().int().min(0).max(120000).default(0),
  userFeedback: z.enum(TELEMETRY_FEEDBACKS).default('neutral'),
  metadata: z.record(z.unknown()).default({}),
});

export const riskShieldRedTeamSampleSchema = z.object({
  eventId: z.string().min(1).max(120).optional(),
  eventType: z.string().max(80).default('risk.redteam.sample'),
  sourcePlatform: z.string().max(80).default('riskshield-platform'),
  projectCode: z.string().min(1).max(80),
  scene: z.string().max(80).default('LLM_INPUT'),
  category: z.string().max(80).default('SECURITY_ATTACK'),
  input: z.union([z.string().min(1), z.record(z.unknown())]),
  expectedVerdict: z.string().max(40).default('BLOCK'),
  riskScore: z.number().min(0).max(100).default(90),
  capturedAt: z.string().optional(),
});

export const promoteTelemetrySchema = z.object({
  datasetId: z.string().min(1),
  expected: z.record(z.unknown()),
  difficulty: z.enum(CASE_DIFFICULTIES).default('hard'),
  tags: z.array(z.string()).default(['线上回流']),
});

export const createDataSourceSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/),
  name: z.string().min(2).max(100),
  platformName: z.string().min(2).max(100),
  connectorType: z.enum(['mock-dataplatform', 'http-pull', 'edp-api-pull']).default('mock-dataplatform'),
  endpointUrl: z.string().min(1).max(500),
  sourceTable: z.string().min(1).max(120),
  domain: z.string().min(1).max(60).default('核心业务'),
  description: z.string().max(400).default(''),
});

export const createDataSinkSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/),
  name: z.string().min(2).max(100),
  platformName: z.string().min(2).max(100),
  sinkType: z.enum(['mock-dataplatform', 'http-webhook', 'riskshield-feedback']).default('mock-dataplatform'),
  endpointUrl: z.string().min(1).max(500),
  targetTable: z.string().min(1).max(120),
  enabled: z.boolean().default(true),
});

export const createScheduleSchema = z.object({
  name: z.string().min(2).max(100),
  projectId: z.string().min(1),
  targetVersion: z.string().min(1).max(60),
  datasetId: z.string().min(1),
  gateId: z.string().optional(),
  metricCodes: z.array(z.string()).min(1).max(12),
  cronExpr: z.string().min(5).max(60).default('0 */6 * * *'),
  intervalMinutes: z.number().int().min(5).max(10080).default(360),
  enabled: z.boolean().default(true),
});

export const createAlertChannelSchema = z.object({
  name: z.string().min(2).max(100),
  channelType: z.enum(ALERT_CHANNEL_TYPES).default('mock-im'),
  webhookUrl: z.string().min(1).max(500),
  triggerOn: z.array(z.enum(['WARN', 'BLOCK'])).min(1).default(['BLOCK', 'WARN']),
  enabled: z.boolean().default(true),
});

export const loginSchema = z.object({
  username: z.string().min(2).max(60),
  password: z.string().min(4).max(120),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9_.-]+$/, '用户名仅支持小写字母、数字、下划线和点号'),
  displayName: z.string().min(2).max(60),
  password: z.string().min(6).max(120),
  role: z.enum(USER_ROLES),
  department: z.string().min(1).max(80).default('评测中台研发组'),
});

export const updateUserSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  role: z.enum(USER_ROLES).optional(),
  department: z.string().min(1).max(80).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});
