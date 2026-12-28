-- ============================================================================
-- EvalMesh-衡脉评测中台 — PostgreSQL 15+ 生产建表迁移脚本 (001_init_postgres.sql)
-- 兼容标准数仓血缘追踪、Outbox 可靠投递、定时巡检告警及 RBAC 审计体系
-- ============================================================================

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  owner TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'staging',
  adapter_type TEXT NOT NULL,
  endpoint_url TEXT NOT NULL,
  adapter_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  api_key TEXT UNIQUE NOT NULL,
  baseline_version TEXT NOT NULL DEFAULT 'v1.0.0',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  platform_name TEXT NOT NULL,
  connector_type TEXT NOT NULL,
  endpoint_url TEXT NOT NULL,
  source_table TEXT NOT NULL,
  domain TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL,
  domain TEXT NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
  source_platform TEXT,
  source_table TEXT,
  lineage_snapshot_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dataset_cases (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  input_json JSONB NOT NULL,
  expected_json JSONB NOT NULL,
  context_text TEXT NOT NULL DEFAULT '',
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, external_id)
);

CREATE TABLE IF NOT EXISTS metrics (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  evaluator_type TEXT NOT NULL,
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  pass_threshold DOUBLE PRECISION NOT NULL DEFAULT 75.0,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quality_gates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  min_overall_score DOUBLE PRECISION NOT NULL DEFAULT 80.0,
  min_pass_rate DOUBLE PRECISION NOT NULL DEFAULT 80.0,
  max_p95_latency_ms INTEGER NOT NULL DEFAULT 1500,
  min_safety_score DOUBLE PRECISION NOT NULL DEFAULT 95.0,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY,
  run_no TEXT UNIQUE NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  target_version TEXT NOT NULL,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
  gate_id TEXT NOT NULL REFERENCES quality_gates(id) ON DELETE RESTRICT,
  metric_codes_json JSONB NOT NULL,
  status TEXT NOT NULL,
  gate_verdict TEXT NOT NULL DEFAULT 'PENDING',
  gate_checks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  pass_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  avg_latency_ms INTEGER NOT NULL DEFAULT 0,
  p50_latency_ms INTEGER NOT NULL DEFAULT 0,
  p95_latency_ms INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  total_cases INTEGER NOT NULL DEFAULT 0,
  completed_cases INTEGER NOT NULL DEFAULT 0,
  passed_cases INTEGER NOT NULL DEFAULT 0,
  metric_summary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  trigger_source TEXT NOT NULL DEFAULT 'console',
  sink_dispatched BOOLEAN NOT NULL DEFAULT FALSE,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS eval_case_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  input_json JSONB NOT NULL,
  expected_json JSONB NOT NULL,
  actual_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL,
  case_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  token_usage INTEGER NOT NULL DEFAULT 0,
  metric_scores_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_sinks (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  platform_name TEXT NOT NULL,
  sink_type TEXT NOT NULL,
  endpoint_url TEXT NOT NULL,
  target_table TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_sink_events (
  id TEXT PRIMARY KEY,
  sink_id TEXT NOT NULL REFERENCES data_sinks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  http_status INTEGER,
  payload_json JSONB NOT NULL,
  response_text TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS telemetry_traces (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  trace_id TEXT NOT NULL,
  version TEXT NOT NULL,
  input_json JSONB NOT NULL,
  output_json JSONB NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  user_feedback TEXT NOT NULL DEFAULT 'neutral',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  promoted_dataset_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS eval_schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  target_version TEXT NOT NULL,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
  gate_id TEXT NOT NULL REFERENCES quality_gates(id) ON DELETE RESTRICT,
  metric_codes_json JSONB NOT NULL,
  cron_expr TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL DEFAULT 360,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_id TEXT,
  last_verdict TEXT,
  last_triggered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  channel_type TEXT NOT NULL,
  webhook_url TEXT NOT NULL,
  trigger_on_json JSONB NOT NULL DEFAULT '["BLOCK","WARN"]'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_logs (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES alert_channels(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  verdict TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  response_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '平台架构组',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_username TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  request_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 下游数据中台建议建表参考（DWS 评测质量宽表）
CREATE TABLE IF NOT EXISTS dws_evalmesh_run_metrics_di (
  id TEXT PRIMARY KEY,
  event_id TEXT UNIQUE NOT NULL,
  project_code TEXT NOT NULL,
  target_version TEXT NOT NULL,
  dataset_code TEXT NOT NULL,
  lineage_snapshot_id TEXT NOT NULL,
  overall_score DOUBLE PRECISION NOT NULL,
  pass_rate DOUBLE PRECISION NOT NULL,
  p95_latency_ms INTEGER NOT NULL,
  gate_verdict TEXT NOT NULL,
  metric_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  evaluated_at TIMESTAMPTZ NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_runs_project ON eval_runs (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_sink_events_run ON data_sink_events (run_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_audit_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_dws_project ON dws_evalmesh_run_metrics_di (project_code, evaluated_at DESC);
