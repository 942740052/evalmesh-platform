import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class EvalMeshDB {
  public readonly sqlite: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.sqlite = new DatabaseSync(dbPath);
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
  }

  private migrate(): void {
    this.sqlite.exec(`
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
        adapter_config_json TEXT NOT NULL DEFAULT '{}',
        api_key TEXT UNIQUE NOT NULL,
        baseline_version TEXT NOT NULL DEFAULT 'v1.0.0',
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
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
        last_synced_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        version TEXT NOT NULL,
        domain TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
        source_platform TEXT,
        source_table TEXT,
        lineage_snapshot_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dataset_cases (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
        external_id TEXT NOT NULL,
        input_json TEXT NOT NULL,
        expected_json TEXT NOT NULL,
        context_text TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        difficulty TEXT NOT NULL DEFAULT 'medium',
        created_at TEXT NOT NULL,
        UNIQUE(dataset_id, external_id)
      );

      CREATE TABLE IF NOT EXISTS metrics (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        evaluator_type TEXT NOT NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        default_weight REAL NOT NULL DEFAULT 1.0,
        pass_threshold REAL NOT NULL DEFAULT 75.0,
        is_builtin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS quality_gates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        min_overall_score REAL NOT NULL DEFAULT 80.0,
        min_pass_rate REAL NOT NULL DEFAULT 80.0,
        max_p95_latency_ms INTEGER NOT NULL DEFAULT 1500,
        min_safety_score REAL NOT NULL DEFAULT 95.0,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS eval_runs (
        id TEXT PRIMARY KEY,
        run_no TEXT UNIQUE NOT NULL,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        target_version TEXT NOT NULL,
        dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
        gate_id TEXT NOT NULL REFERENCES quality_gates(id) ON DELETE RESTRICT,
        metric_codes_json TEXT NOT NULL,
        status TEXT NOT NULL,
        gate_verdict TEXT NOT NULL DEFAULT 'PENDING',
        gate_checks_json TEXT NOT NULL DEFAULT '[]',
        overall_score REAL NOT NULL DEFAULT 0,
        pass_rate REAL NOT NULL DEFAULT 0,
        avg_latency_ms INTEGER NOT NULL DEFAULT 0,
        p50_latency_ms INTEGER NOT NULL DEFAULT 0,
        p95_latency_ms INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        total_cases INTEGER NOT NULL DEFAULT 0,
        completed_cases INTEGER NOT NULL DEFAULT 0,
        passed_cases INTEGER NOT NULL DEFAULT 0,
        metric_summary_json TEXT NOT NULL DEFAULT '[]',
        trigger_source TEXT NOT NULL DEFAULT 'console',
        sink_dispatched INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at TEXT NOT NULL,
        finished_at TEXT
      );

      CREATE TABLE IF NOT EXISTS eval_case_results (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
        case_id TEXT NOT NULL,
        external_id TEXT NOT NULL,
        difficulty TEXT NOT NULL DEFAULT 'medium',
        input_json TEXT NOT NULL,
        expected_json TEXT NOT NULL,
        actual_output_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL,
        case_score REAL NOT NULL DEFAULT 0,
        passed INTEGER NOT NULL DEFAULT 0,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        token_usage INTEGER NOT NULL DEFAULT 0,
        metric_scores_json TEXT NOT NULL DEFAULT '[]',
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_sinks (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        platform_name TEXT NOT NULL,
        sink_type TEXT NOT NULL,
        endpoint_url TEXT NOT NULL,
        target_table TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_sink_events (
        id TEXT PRIMARY KEY,
        sink_id TEXT NOT NULL REFERENCES data_sinks(id) ON DELETE CASCADE,
        run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL,
        http_status INTEGER,
        payload_json TEXT NOT NULL,
        response_text TEXT,
        retry_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        delivered_at TEXT
      );

      CREATE TABLE IF NOT EXISTS telemetry_traces (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        trace_id TEXT NOT NULL,
        version TEXT NOT NULL,
        input_json TEXT NOT NULL,
        output_json TEXT NOT NULL,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        user_feedback TEXT NOT NULL DEFAULT 'neutral',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        promoted_dataset_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mock_dataplatform_warehouse (
        id TEXT PRIMARY KEY,
        target_table TEXT NOT NULL,
        event_id TEXT NOT NULL,
        project_code TEXT NOT NULL,
        target_version TEXT NOT NULL,
        dataset_code TEXT NOT NULL,
        lineage_snapshot_id TEXT NOT NULL,
        overall_score REAL NOT NULL,
        pass_rate REAL NOT NULL,
        p95_latency_ms INTEGER NOT NULL,
        gate_verdict TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        ingested_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS eval_schedules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        target_version TEXT NOT NULL,
        dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
        gate_id TEXT NOT NULL REFERENCES quality_gates(id) ON DELETE RESTRICT,
        metric_codes_json TEXT NOT NULL,
        cron_expr TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 360,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_id TEXT,
        last_verdict TEXT,
        last_triggered_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS alert_channels (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        channel_type TEXT NOT NULL,
        webhook_url TEXT NOT NULL,
        trigger_on_json TEXT NOT NULL DEFAULT '["BLOCK","WARN"]',
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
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
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        department TEXT NOT NULL DEFAULT '平台架构组',
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL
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
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_cases_dataset ON dataset_cases(dataset_id);
      CREATE INDEX IF NOT EXISTS idx_runs_project ON eval_runs(project_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_results_run ON eval_case_results(run_id);
      CREATE INDEX IF NOT EXISTS idx_sink_events_run ON data_sink_events(run_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_telemetry_project ON telemetry_traces(project_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alert_logs_created ON alert_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    `);
  }

  public close(): void {
    this.sqlite.close();
  }
}
