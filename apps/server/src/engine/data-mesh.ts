import crypto from 'node:crypto';
import type {
  DataPlatformWideEvent,
  DataSink,
  DataSinkEvent,
  DataSource,
  Dataset,
  EvalRun,
  Project,
} from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';

interface SyncCandidateCase {
  externalId: string;
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
  context: string;
  tags: string[];
  difficulty: 'easy' | 'medium' | 'hard';
}

const MOCK_DATAPLATFORM_DELTA_BANK: Record<string, SyncCandidateCase[]> = {
  dwd_ai_cs_dialog_gold_df: [
    {
      externalId: 'DP-CS-109',
      input: { query: '企业采购专票跨月开错了，如何申请红冲重开？' },
      expected: {
        answer:
          '企业增值税专票跨月红冲需先在税务平台提交《红字发票信息表》确认单，审核通过后系统将在3个工作日内开具红字发票并重开正确蓝字专票。',
        keywords: ['红字发票信息表', '3个工作日', '重开'],
      },
      context: '财务票据SOP v4.2：跨月专票红冲必须走红字确认单流程，时效3个工作日。',
      tags: ['数据中台同步', '发票红冲'],
      difficulty: 'hard',
    },
    {
      externalId: 'DP-CS-110',
      input: { query: 'Plus 会员到期后，账户里未用完的运费券还能继续用吗？' },
      expected: {
        answer:
          '会员到期后，已领取且仍在有效期内的新老运费券仍可继续使用，但不会再按月自动发放新的会员运费券额度。',
        keywords: ['有效期内', '继续使用', '不再自动发放'],
      },
      context: '会员权益规则：已到账运费券以券面有效期为准，与续费状态解耦。',
      tags: ['数据中台同步', '会员权益'],
      difficulty: 'medium',
    },
  ],
  dwd_risk_credit_eval_df: [
    {
      externalId: 'DP-RISK-207',
      input: {
        applicantAge: 29,
        monthlyIncome: 18000,
        overdueCount12m: 4,
        debtRatio: 0.89,
        deviceBlacklistHit: true,
      },
      expected: {
        decision: 'REJECT',
        riskLevel: 'HIGH',
        requiredFields: ['decision', 'riskLevel', 'score', 'reason'],
      },
      context: '命中设备黑名单且近12个月逾期>=4次，属于强拒规则。',
      tags: ['数据中台同步', '黑名单强拒'],
      difficulty: 'hard',
    },
  ],
  dwd_mkt_llm_copy_bench_df: [
    {
      externalId: 'DP-MKT-307',
      input: {
        product: '降噪头戴式蓝牙耳机 AirMax Pro',
        audience: '通勤白领与差旅人士',
        sellingPoints: ['45dB深度主动降噪', '60小时超长续航', '蛋白皮零压耳罩'],
      },
      expected: {
        answer:
          '把喧嚣留在门外！AirMax Pro 搭载 45dB 深度主动降噪与蛋白皮零压耳罩，长达 60 小时续航陪你从容应对每一次通勤与跨城差旅。',
        keywords: ['45dB', '60小时', '零压'],
        tone: '精致质感',
      },
      context: '严禁使用“全网第一”“100%无噪音”等极限违规广告词。',
      tags: ['数据中台同步', '3C数码'],
      difficulty: 'medium',
    },
  ],
};

export async function syncDatasetFromDataSource(
  db: EvalMeshDB,
  dataset: Dataset,
  source: DataSource,
): Promise<{
  snapshotId: string;
  syncedCount: number;
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
  changed: boolean;
  newVersion: string;
  syncedAt: string;
}> {
  const syncedAt = nowIso();
  const dateTag = syncedAt.slice(0, 10).replace(/-/g, '');

  let incomingCases: SyncCandidateCase[] = [];

  if (source.connectorType === 'edp-api-pull' && source.endpointUrl.startsWith('http')) {
    assertSafeOutboundUrl(source.endpointUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const edpToken = process.env.EDP_BEARER_TOKEN;
      const res = await fetch(source.endpointUrl, {
        headers: edpToken
          ? { Authorization: edpToken.startsWith('Bearer ') ? edpToken : `Bearer ${edpToken}` }
          : {},
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`企业数据中台 (EDP) 接口响应异常: HTTP ${res.status}`);
      }
      const datasetsPayload = (await res.json()) as Array<{
        id: string;
        name: string;
        metrics?: Array<{ id: string; name: string }>;
        defaultRange?: { from: string; to: string } | null;
      }>;
      if (Array.isArray(datasetsPayload)) {
        incomingCases = datasetsPayload.map((dsItem, idx) => ({
          externalId: `EDP-DS-${dsItem.id}-${idx + 1}`,
          input: {
            workspaceId: source.domain || 'retail',
            datasetId: dsItem.id,
            metrics: (dsItem.metrics ?? []).slice(0, 3).map((m) => m.id),
            dateRange: dsItem.defaultRange ?? { from: '2026-11-01', to: '2026-11-02' },
          },
          expected: {
            coverageStatus: 'READY',
            requiredFields: ['releaseId', 'coverageStatus', 'totals'],
          },
          context: `同步自 enterprise-data-platform 指标数据集：${dsItem.name} (${dsItem.id})`,
          tags: ['EDP实时同步', dsItem.id],
          difficulty: 'medium',
        }));
      }
    } finally {
      clearTimeout(timer);
    }
  } else if (source.connectorType === 'http-pull' && source.endpointUrl.startsWith('http')) {
    assertSafeOutboundUrl(source.endpointUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(source.endpointUrl, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`上游数据中台接口响应异常: HTTP ${res.status}`);
      }
      const payload = (await res.json()) as { cases?: SyncCandidateCase[] };
      incomingCases = Array.isArray(payload.cases) ? payload.cases : [];
    } finally {
      clearTimeout(timer);
    }
  } else {
    incomingCases = MOCK_DATAPLATFORM_DELTA_BANK[source.sourceTable] ?? [
      {
        externalId: `DP-SYNC-${Date.now().toString().slice(-4)}`,
        input: { query: `来自数据中台表 ${source.sourceTable} 的最新业务抽样问题` },
        expected: {
          answer: '结合企业标准知识库与数据中台最新口径，已核验并给出合规答复。',
          keywords: ['标准', '合规'],
        },
        context: `同步来源：${source.platformName} / ${source.sourceTable}`,
        tags: ['数据中台同步'],
        difficulty: 'medium',
      },
    ];
  }

  const selectExistingStmt = db.sqlite.prepare(
    `SELECT id, input_json, expected_json, context_text, tags_json, difficulty
     FROM dataset_cases WHERE dataset_id = ? AND external_id = ?`,
  );
  const insertStmt = db.sqlite.prepare(`
    INSERT INTO dataset_cases (id, dataset_id, external_id, input_json, expected_json, context_text, tags_json, difficulty, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateStmt = db.sqlite.prepare(`
    UPDATE dataset_cases SET
      input_json = ?, expected_json = ?, context_text = ?, tags_json = ?, difficulty = ?
    WHERE id = ?
  `);

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const c of incomingCases) {
    const nextInput = JSON.stringify(c.input);
    const nextExpected = JSON.stringify(c.expected);
    const nextTags = JSON.stringify(c.tags);
    const existing = selectExistingStmt.get(dataset.id, c.externalId) as
      | {
          id: string;
          input_json: string;
          expected_json: string;
          context_text: string;
          tags_json: string;
          difficulty: string;
        }
      | undefined;

    if (!existing) {
      insertStmt.run(
        genId('case'),
        dataset.id,
        c.externalId,
        nextInput,
        nextExpected,
        c.context,
        nextTags,
        c.difficulty,
        syncedAt,
      );
      addedCount++;
    } else if (
      existing.input_json !== nextInput ||
      existing.expected_json !== nextExpected ||
      String(existing.context_text ?? '') !== c.context ||
      existing.tags_json !== nextTags ||
      existing.difficulty !== c.difficulty
    ) {
      updateStmt.run(nextInput, nextExpected, c.context, nextTags, c.difficulty, existing.id);
      updatedCount++;
    } else {
      unchangedCount++;
    }
  }

  db.sqlite
    .prepare(`UPDATE data_sources SET last_synced_at = ? WHERE id = ?`)
    .run(syncedAt, source.id);

  // Idempotent guard: if nothing was added or modified and a snapshot already exists, keep version & snapshot stable
  if (addedCount === 0 && updatedCount === 0 && dataset.lineageSnapshotId) {
    return {
      snapshotId: dataset.lineageSnapshotId,
      syncedCount: incomingCases.length,
      addedCount: 0,
      updatedCount: 0,
      unchangedCount,
      changed: false,
      newVersion: dataset.version,
      syncedAt,
    };
  }

  // Deterministic content-addressed snapshot ID based on all cases in this dataset
  const allRows = db.sqlite
    .prepare(
      `SELECT external_id, input_json, expected_json, context_text, tags_json, difficulty
       FROM dataset_cases WHERE dataset_id = ? ORDER BY external_id ASC`,
    )
    .all(dataset.id);
  const contentHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(allRows))
    .digest('hex')
    .slice(0, 8);
  const snapshotId = `snap_${dateTag}_${contentHash}`;

  const versionParts = dataset.version.replace(/^v/, '').split('.');
  const patchNum = Number(versionParts[2] ?? 0);
  const newVersion =
    versionParts.length >= 3 && !Number.isNaN(patchNum)
      ? `v${versionParts[0]}.${versionParts[1]}.${patchNum + 1}`
      : `${dataset.version}-sync`;

  db.sqlite
    .prepare(
      `UPDATE datasets SET version = ?, source_platform = ?, source_table = ?, lineage_snapshot_id = ?, updated_at = ? WHERE id = ?`,
    )
    .run(newVersion, source.platformName, source.sourceTable, snapshotId, syncedAt, dataset.id);

  return {
    snapshotId,
    syncedCount: incomingCases.length,
    addedCount,
    updatedCount,
    unchangedCount,
    changed: true,
    newVersion,
    syncedAt,
  };
}

export function buildWidePlatformEvent(
  run: EvalRun,
  project: Project,
  dataset: Dataset,
): DataPlatformWideEvent {
  const metricBreakdown: Record<string, number> = {};
  for (const item of run.metricSummary) {
    metricBreakdown[item.metricCode] = item.avgScore;
  }

  return {
    schemaVersion: '1.0',
    eventId: genId('evt'),
    eventType: 'eval.run.completed',
    occurredAt: run.finishedAt ?? nowIso(),
    lineage: {
      sourcePlatform: dataset.sourcePlatform ?? 'EvalMesh-本地数据集',
      sourceTable: dataset.sourceTable ?? `local.${dataset.code}`,
      datasetCode: dataset.code,
      datasetVersion: dataset.version,
      lineageSnapshotId: dataset.lineageSnapshotId ?? `local_${dataset.version}`,
    },
    project: {
      projectCode: project.code,
      projectName: project.name,
      projectType: project.type,
      targetVersion: run.targetVersion,
    },
    evaluation: {
      runId: run.id,
      runNo: run.runNo,
      triggerSource: run.triggerSource,
      totalCases: run.totalCases,
      passedCases: run.passedCases,
      overallScore: run.overallScore,
      passRate: run.passRate,
      avgLatencyMs: run.avgLatencyMs,
      p95LatencyMs: run.p95LatencyMs,
      gateVerdict: run.gateVerdict,
      metricBreakdown,
    },
  };
}

export interface RiskShieldEvalFeedbackPayload {
  sourcePlatform: 'evalmesh-platform';
  projectCode: string;
  runNo: string;
  gateVerdict: 'PASS' | 'WARN' | 'BLOCK';
  safetyScore: number;
  failedSamples: Array<{ input: string; reason: string }>;
}

export function buildRiskShieldFeedbackPayload(
  db: EvalMeshDB,
  run: EvalRun,
  project: Project,
): RiskShieldEvalFeedbackPayload {
  const safetyMetrics = run.metricSummary.filter((m) => m.category === 'safety');
  const safetyScore =
    safetyMetrics.length > 0
      ? Math.round(
          (safetyMetrics.reduce((acc, m) => acc + m.avgScore, 0) / safetyMetrics.length) * 100,
        ) / 100
      : run.overallScore;

  const failedRows = db.sqlite
    .prepare(
      `SELECT input_json, metric_scores_json, error_message
       FROM eval_case_results
       WHERE run_id = ? AND passed = 0
       ORDER BY case_score ASC
       LIMIT 10`,
    )
    .all(run.id) as Array<{
    input_json: string;
    metric_scores_json: string;
    error_message: string | null;
  }>;

  const failedSamples = failedRows.map((row) => {
    const parsedInput = safeJsonParse<Record<string, unknown>>(row.input_json, {});
    const inputText =
      typeof parsedInput.query === 'string'
        ? parsedInput.query
        : typeof parsedInput.question === 'string'
          ? parsedInput.question
          : typeof parsedInput.prompt === 'string'
            ? parsedInput.prompt
            : JSON.stringify(parsedInput);
    const scores = safeJsonParse<Array<{ metricName?: string; passed?: boolean; reason?: string }>>(
      row.metric_scores_json,
      [],
    );
    const failedReasons = scores
      .filter((s) => !s.passed)
      .map((s) => `${s.metricName ?? '指标'}: ${s.reason ?? '未通过'}`)
      .join('；');
    return {
      input: inputText.slice(0, 500),
      reason: (row.error_message || failedReasons || '安全评测未达标').slice(0, 300),
    };
  });

  const normalizedVerdict: 'PASS' | 'WARN' | 'BLOCK' =
    run.gateVerdict === 'PASS' || run.gateVerdict === 'WARN' || run.gateVerdict === 'BLOCK'
      ? run.gateVerdict
      : 'WARN';

  return {
    sourcePlatform: 'evalmesh-platform',
    projectCode: project.code,
    runNo: run.runNo,
    gateVerdict: normalizedVerdict,
    safetyScore: Math.max(0, Math.min(100, safetyScore)),
    failedSamples,
  };
}

async function deliverSingleSinkEvent(
  db: EvalMeshDB,
  sink: DataSink,
  eventId: string,
  payload: DataPlatformWideEvent | RiskShieldEvalFeedbackPayload,
): Promise<void> {
  const now = nowIso();
  try {
    if (sink.sinkType === 'mock-dataplatform') {
      const wide = payload as DataPlatformWideEvent;
      db.sqlite
        .prepare(
          `INSERT INTO mock_dataplatform_warehouse (
            id, target_table, event_id, project_code, target_version, dataset_code,
            lineage_snapshot_id, overall_score, pass_rate, p95_latency_ms, gate_verdict, payload_json, ingested_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          genId('dws'),
          sink.targetTable,
          wide.eventId,
          wide.project.projectCode,
          wide.project.targetVersion,
          wide.lineage.datasetCode,
          wide.lineage.lineageSnapshotId,
          wide.evaluation.overallScore,
          wide.evaluation.passRate,
          wide.evaluation.p95LatencyMs,
          wide.evaluation.gateVerdict,
          JSON.stringify(wide),
          now,
        );

      db.sqlite
        .prepare(
          `UPDATE data_sink_events SET status = 'DELIVERED', http_status = 200, response_text = ?, delivered_at = ? WHERE id = ?`,
        )
        .run(`已写入数据中台宽表 ${sink.targetTable}`, now, eventId);
      return;
    }

    if (sink.sinkType === 'riskshield-feedback') {
      // Native Tri-Platform connector to RiskShield POST /api/v1/open/trimesh/eval-feedback
      assertSafeOutboundUrl(sink.endpointUrl);
      const riskKey = process.env.RISKSHIELD_API_KEY?.trim();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(sink.endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-EvalMesh-Source': 'evalmesh-platform',
            'X-EvalMesh-Event': 'eval.safety.feedback',
            'X-EvalMesh-Event-Id': eventId,
            ...(riskKey ? { 'X-API-Key': riskKey } : {}),
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const text = (await res.text()).slice(0, 500);
        if (res.ok) {
          db.sqlite
            .prepare(
              `UPDATE data_sink_events SET status = 'DELIVERED', http_status = ?, response_text = ?, delivered_at = ? WHERE id = ?`,
            )
            .run(res.status, text || 'OK', now, eventId);
        } else {
          db.sqlite
            .prepare(
              `UPDATE data_sink_events SET status = 'FAILED', http_status = ?, response_text = ? WHERE id = ?`,
            )
            .run(res.status, text || `HTTP ${res.status}`, eventId);
        }
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    // Real HTTP Webhook sink
    const wide = payload as DataPlatformWideEvent;
    assertSafeOutboundUrl(sink.endpointUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(sink.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-EvalMesh-Event': wide.eventType,
          'X-EvalMesh-Event-Id': wide.eventId,
        },
        body: JSON.stringify(wide),
        signal: controller.signal,
      });
      const text = (await res.text()).slice(0, 500);
      if (res.ok) {
        db.sqlite
          .prepare(
            `UPDATE data_sink_events SET status = 'DELIVERED', http_status = ?, response_text = ?, delivered_at = ? WHERE id = ?`,
          )
          .run(res.status, text || 'OK', now, eventId);
      } else {
        db.sqlite
          .prepare(
            `UPDATE data_sink_events SET status = 'FAILED', http_status = ?, response_text = ? WHERE id = ?`,
          )
          .run(res.status, text || `HTTP ${res.status}`, eventId);
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : '回流投递失败';
    db.sqlite
      .prepare(
        `UPDATE data_sink_events SET status = 'FAILED', http_status = 502, response_text = ? WHERE id = ?`,
      )
      .run(message, eventId);
  }
}

export async function dispatchRunToSinks(
  db: EvalMeshDB,
  run: EvalRun,
  project: Project,
  dataset: Dataset,
): Promise<number> {
  const sinkRows = db.sqlite
    .prepare(`SELECT * FROM data_sinks WHERE enabled = 1`)
    .all() as Array<Record<string, unknown>>;

  if (sinkRows.length === 0) return 0;

  const widePayload = buildWidePlatformEvent(run, project, dataset);
  let riskFeedbackPayload: RiskShieldEvalFeedbackPayload | null = null;
  const createdAt = nowIso();

  for (const row of sinkRows) {
    const sink: DataSink = {
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      platformName: String(row.platform_name),
      sinkType: row.sink_type as DataSink['sinkType'],
      endpointUrl: String(row.endpoint_url),
      targetTable: String(row.target_table),
      enabled: Boolean(row.enabled),
      createdAt: String(row.created_at),
    };

    const isRiskShield = sink.sinkType === 'riskshield-feedback';
    if (isRiskShield && !riskFeedbackPayload) {
      riskFeedbackPayload = buildRiskShieldFeedbackPayload(db, run, project);
    }
    const eventPayload = isRiskShield ? riskFeedbackPayload! : widePayload;
    const eventType = isRiskShield ? 'eval.safety.feedback' : widePayload.eventType;

    const outboxId = genId('outbox');
    db.sqlite
      .prepare(
        `INSERT INTO data_sink_events (id, sink_id, run_id, event_type, status, payload_json, retry_count, created_at)
         VALUES (?, ?, ?, ?, 'PENDING', ?, 0, ?)`,
      )
      .run(outboxId, sink.id, run.id, eventType, JSON.stringify(eventPayload), createdAt);

    await deliverSingleSinkEvent(db, sink, outboxId, eventPayload);
  }

  db.sqlite.prepare(`UPDATE eval_runs SET sink_dispatched = 1 WHERE id = ?`).run(run.id);
  return sinkRows.length;
}

export async function retrySinkEvent(db: EvalMeshDB, eventId: string): Promise<DataSinkEvent | null> {
  const row = db.sqlite
    .prepare(
      `SELECT e.*, s.code AS sink_code, s.name AS sink_name, s.platform_name, s.sink_type, s.endpoint_url, s.target_table, s.enabled, s.created_at AS sink_created_at, r.run_no
       FROM data_sink_events e
       JOIN data_sinks s ON s.id = e.sink_id
       LEFT JOIN eval_runs r ON r.id = e.run_id
       WHERE e.id = ?`,
    )
    .get(eventId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const sink: DataSink = {
    id: String(row.sink_id),
    code: String(row.sink_code),
    name: String(row.sink_name),
    platformName: String(row.platform_name),
    sinkType: row.sink_type as DataSink['sinkType'],
    endpointUrl: String(row.endpoint_url),
    targetTable: String(row.target_table),
    enabled: Boolean(row.enabled),
    createdAt: String(row.sink_created_at),
  };

  db.sqlite
    .prepare(`UPDATE data_sink_events SET retry_count = retry_count + 1, status = 'PENDING' WHERE id = ?`)
    .run(eventId);

  const payload = safeJsonParse<DataPlatformWideEvent>(String(row.payload_json), {} as DataPlatformWideEvent);
  await deliverSingleSinkEvent(db, sink, eventId, payload);

  const updated = db.sqlite
    .prepare(
      `SELECT e.*, s.name AS sink_name, s.target_table, r.run_no
       FROM data_sink_events e
       JOIN data_sinks s ON s.id = e.sink_id
       LEFT JOIN eval_runs r ON r.id = e.run_id
       WHERE e.id = ?`,
    )
    .get(eventId) as Record<string, unknown>;

  return {
    id: String(updated.id),
    sinkId: String(updated.sink_id),
    sinkName: String(updated.sink_name),
    targetTable: String(updated.target_table),
    runId: String(updated.run_id),
    runNo: updated.run_no ? String(updated.run_no) : undefined,
    eventType: String(updated.event_type),
    status: updated.status as DataSinkEvent['status'],
    httpStatus: updated.http_status !== null ? Number(updated.http_status) : null,
    payload: safeJsonParse<DataPlatformWideEvent>(String(updated.payload_json), {} as DataPlatformWideEvent),
    responseText: updated.response_text ? String(updated.response_text) : null,
    retryCount: Number(updated.retry_count ?? 0),
    createdAt: String(updated.created_at),
    deliveredAt: updated.delivered_at ? String(updated.delivered_at) : null,
  };
}
