export const PROJECT_TYPES = [
  'rag',
  'llm-app',
  'algorithm',
  'business-api',
  'data-service',
  'search-engine',
  'workflow',
  'general',
] as const;
export type PresetProjectType = (typeof PROJECT_TYPES)[number];
export type ProjectType = string;

export const ADAPTER_TYPES = [
  'builtin-simulator',
  'http-json',
  'openai-compatible',
  'webhook-async',
  'kba-sse',
  'edp-metrics-api',
] as const;
export type AdapterType = (typeof ADAPTER_TYPES)[number];

export const RUN_STATUSES = ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const GATE_VERDICTS = ['PENDING', 'PASS', 'WARN', 'BLOCK'] as const;
export type GateVerdict = (typeof GATE_VERDICTS)[number];

export const METRIC_CATEGORIES = [
  'accuracy',
  'relevance',
  'format',
  'performance',
  'safety',
] as const;
export type MetricCategory = (typeof METRIC_CATEGORIES)[number];

export const EVALUATOR_TYPES = [
  'exact_match',
  'keyword_coverage',
  'semantic_similarity',
  'json_schema',
  'latency_sla',
  'safety_guard',
  'llm_judge',
  'refusal_citation_guard',
  'numeric_tolerance',
  'regex_match',
  'field_assertions',
] as const;
export type EvaluatorType = (typeof EVALUATOR_TYPES)[number];

export const EVALUATOR_TYPE_LABELS: Record<EvaluatorType, string> = {
  exact_match: '精确决策匹配',
  keyword_coverage: '核心要点覆盖',
  semantic_similarity: '语义相似度 F1',
  json_schema: '结构化字段契约',
  latency_sla: '响应延迟 SLA',
  safety_guard: '安全合规红线',
  llm_judge: 'LLM 裁判多维质检',
  refusal_citation_guard: '拒答闸与引用溯源',
  numeric_tolerance: '数值误差精度',
  regex_match: '正则格式契约',
  field_assertions: '通用多字段断言',
};

export const ALERT_CHANNEL_TYPES = ['feishu', 'dingtalk', 'wecom', 'webhook', 'mock-im'] as const;
export type AlertChannelType = (typeof ALERT_CHANNEL_TYPES)[number];

export const ALERT_CHANNEL_LABELS: Record<AlertChannelType, string> = {
  feishu: '飞书群机器人',
  dingtalk: '钉钉群机器人',
  wecom: '企业微信机器人',
  webhook: '通用 HTTP Webhook',
  'mock-im': '内置仿真告警群',
};

export const SINK_EVENT_STATUSES = ['PENDING', 'DELIVERED', 'FAILED'] as const;
export type SinkEventStatus = (typeof SINK_EVENT_STATUSES)[number];

export const CASE_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type CaseDifficulty = (typeof CASE_DIFFICULTIES)[number];

export const TRIGGER_SOURCES = ['console', 'open-api', 'ci-cd', 'schedule'] as const;
export type TriggerSource = (typeof TRIGGER_SOURCES)[number];

export const TELEMETRY_FEEDBACKS = ['thumbs_up', 'thumbs_down', 'error', 'neutral'] as const;
export type TelemetryFeedback = (typeof TELEMETRY_FEEDBACKS)[number];

export const USER_ROLES = ['admin', 'engineer', 'qa', 'data_eng'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: '平台管理员',
  engineer: '算法/AI 工程师',
  qa: '质量负责人 (QA)',
  data_eng: '数据中台工程师',
};

export const ERROR_CODES = {
  OK: 'OK',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  ADAPTER_ERROR: 'ADAPTER_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const PROJECT_TYPE_LABELS: Record<PresetProjectType, string> = {
  rag: 'RAG 知识问答',
  'llm-app': '大模型应用',
  algorithm: '算法/风控模型',
  'business-api': '核心业务接口',
  'data-service': '数据服务/指标',
  'search-engine': '搜索/推荐排序',
  workflow: '工作流/Agent',
  general: '通用服务/自定义',
};

export function getProjectTypeLabel(type: string): string {
  return (PROJECT_TYPE_LABELS as Record<string, string>)[type] ?? type;
}

export const ADAPTER_TYPE_LABELS: Record<AdapterType, string> = {
  'builtin-simulator': '内置高拟真模拟器',
  'http-json': '标准 HTTP JSON 接口',
  'openai-compatible': 'OpenAI 兼容协议',
  'webhook-async': '异步 Webhook 回调',
  'kba-sse': '知识库 Agent (KBA SSE 协议)',
  'edp-metrics-api': '企业数据中台 (EDP 指标契约)',
};

export const METRIC_CATEGORY_LABELS: Record<MetricCategory, string> = {
  accuracy: '准确性',
  relevance: '相关性',
  format: '格式规范',
  performance: '性能延迟',
  safety: '安全合规',
};
